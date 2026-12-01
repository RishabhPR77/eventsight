const crypto=require("crypto")
const jwt=require("jsonwebtoken")
const bcrypt=require("bcryptjs")
const { User } = require("../models/user.model.js");
const { hashSecret, matchesStoredHash } = require("../utility/secrets.js");
const {ApiError}=require("../utility/ApiError.js")
const {ApiResponse}=require("../utility/ApiResponse.js")
const {asyncHandler}=require("../utility/AsyncHandler.js");
const { Otp } = require("../models/otp.model.js");
const { otpEmail } = require("../utility/emailTemplates.js");
const { sendEmail } = require("../utility/sendEmail.js");
const { cookieOptions } = require("../utility/cookieOptions.js");
const { hasOpenDeals, removeUserData } = require("../utility/dealRules.js");

const MAX_OTP_ATTEMPTS=5;
const OTP_RESEND_COOLDOWN_MS=1000*60;
const OTP_LIFETIME_MS=1000*60*5;
const SESSION_COOKIE_MAX_AGE=1000*60*60*24*7;

// Checked against when a username doesn't exist, so a login takes the same time
// either way and can't be used to find out which usernames are registered
const UNKNOWN_USER_HASH=bcrypt.hashSync("no-such-user-placeholder",10);

// Limits email to one address, whichever IP the requests come from
const assertOtpCooldown=async(userId)=>{
    const lastOtp=await Otp.findOne({user:userId}).sort({createdAt:-1});
    if(lastOtp && Date.now()-lastOtp.createdAt.getTime()<OTP_RESEND_COOLDOWN_MS){
        throw new ApiError(429,"Please wait a minute before requesting another OTP")
    }
}

const generateOtp=()=>{
    const otp=crypto.randomInt(100000,1000000).toString();
    return otp;
}

// Replaces any earlier code. Only the hash is stored; the code goes out by email.
const issueOtp=async(userId,purpose)=>{
    const otp=generateOtp();
    await Otp.deleteMany({user:userId});
    await Otp.create({
        user:userId,
        otp:hashSecret(otp),
        purpose,
        expiresAt:new Date(Date.now()+OTP_LIFETIME_MS)
    })
    return otp;
}

const findLiveOtp=(userId,purpose)=>Otp.findOne({user:userId,purpose,expiresAt:{$gt:new Date()}})

// Wrong guesses burn the code, so a 6-digit OTP can't be brute forced
const checkOtp=async(otpRecord,otp)=>{
    if(matchesStoredHash(String(otp),otpRecord.otp)){
        return;
    }
    otpRecord.attempts+=1;
    if(otpRecord.attempts>=MAX_OTP_ATTEMPTS){
        await otpRecord.deleteOne();
        throw new ApiError(429,"Too many wrong attempts. Please request a new OTP")
    }
    await otpRecord.save();
    throw new ApiError(400,"Invalid OTP")
}

const generateRefreshAccessToken=async (userId)=>{
    try {
        const user=await User.findById(userId)
        const accessToken=await user.generateAccessToken()
        const refreshToken=await user.generateRefreshToken()

        user.refreshToken=hashSecret(refreshToken)
        await user.save({validateBeforeSave:false})
        return {accessToken,refreshToken};
    } catch (error) {
        throw new ApiError(500,"Something went wrong while generating access and refreshToken")
    }
}

const registerSponsor=asyncHandler(async(req,res)=>{
    const {username,email,password}=req.body;
    if(!username || !email || !password){
        throw new ApiError(400,"All Fields are required")
    }

    const alreadyExistUser=await User.findOne({$or:[{username},{email}]})
    if(alreadyExistUser){
        throw new ApiError(400,"User already exist")
    }

    const user=await User.create({
        username,
        email,
        password,
        role:"sponsor",
        isVerified:false
    })

    const createdUser=await User.findById(user._id).select("-refreshToken -password")

    const otp=await issueOtp(user._id,"verify");

   try {
     await sendEmail(user.email,otpEmail(otp,"verify"))
   } catch (error) {
        await User.findByIdAndDelete(user._id);
        await Otp.deleteOne({ user: user._id });
        throw new ApiError(500, "Failed to send OTP email");
   }

    return res.status(201).json(
        new ApiResponse(201,createdUser,"Sponsor user created successfully. please verify otp")
    )
})

const registerOrganizer=asyncHandler(async(req,res)=>{
    const {username,email,password}=req.body
    if(!username || !email || !password){
        throw new ApiError(400,"All Fields are required")
    }
    const alreadyExistUser=await User.findOne({$or:[{username},{email}]})
    if(alreadyExistUser){
        throw new ApiError(400,"User already exist")
    }

    const user=await User.create({
        username,
        email,
        password,
        role:"organizer",
        isVerified:false
    })

    const createdUser=await User.findById(user._id).select("-password -refreshToken")

    const otp=await issueOtp(user._id,"verify");

   try {
     await sendEmail(user.email,otpEmail(otp,"verify"))
   } catch (error) {
        await User.findByIdAndDelete(user._id);
        await Otp.deleteOne({ user: user._id });
        throw new ApiError(500, "Failed to send OTP email");
   }

    return res.status(201).json(
        new ApiResponse(201,
            createdUser,
            "Organizer User created successfully. please verify otp"
        )
    )
})

const verifyOtp=asyncHandler(async(req,res)=>{
    const {email,otp}=req.body;
    if(!email || !otp){
        throw new ApiError(400,"Email and OTP are required")
    }

    const user=await User.findOne({email})
    if(!user){
        throw new ApiError(400,"User not found")
    }

    if(user.isVerified){
        throw new ApiError(400,"user already verified")
    }

    const otpRecord=await findLiveOtp(user._id,"verify")
    if(!otpRecord){
        throw new ApiError(400,"OTP expired or not found")
    }

    await checkOtp(otpRecord,otp);

    user.isVerified=true;
    await user.save();
    
    await Otp.deleteOne({user:user._id});

    return res.status(200).json(
        new ApiResponse(200,
            {},
            "Email verified successfully"
        )
    )
})

const login=asyncHandler(async(req,res)=>{
    const {username,password}=req.body;
    if(!username || !password){
        throw new ApiError(400,"All fields are required to Login")
    }
    const checkUser=await User.findOne({username}).select("+password")

    // One answer, and the same amount of work, whether the username or the password is wrong
    const passwordMatches=await bcrypt.compare(password,checkUser?.password || UNKNOWN_USER_HASH)
    if(!checkUser || !passwordMatches){
        throw new ApiError(401,"Invalid username or password")
    }
    if(checkUser.isVerified===false){
        throw new ApiError(400,"Please verify your email first")
    }

    const {accessToken,refreshToken}=await generateRefreshAccessToken(checkUser._id);

    const loggedInUser=await User.findById(checkUser._id).select("-password -refreshToken")

    return res.status(200).cookie("accessToken",accessToken,{...cookieOptions(),maxAge:SESSION_COOKIE_MAX_AGE}).cookie("refreshToken",refreshToken,{...cookieOptions(),maxAge:SESSION_COOKIE_MAX_AGE}).json(
        new ApiResponse(200,
            {
                user:loggedInUser,
                accessToken
            },
            "User logged in Successfully"
        )
    )
})

const logout=asyncHandler(async(req,res)=>{
    await User.findByIdAndUpdate(req.user._id,{$unset:{refreshToken:1}},{new:true})
    const options=cookieOptions()
    return res.status(200)
    .clearCookie("accessToken",options)
    .clearCookie("refreshToken",options)
    .json(
        new ApiResponse(200,
            {},
            "User logout successfully"
        )
    )
})

const refreshAccessToken=asyncHandler(async(req,res)=>{
    const refreshToken=req.cookies?.refreshToken || req.body?.refreshToken;
    if(!refreshToken){
        throw new ApiError(401,"Unauthorized request")
    }
    let decoded;
    try{
        decoded=jwt.verify(refreshToken,process.env.REFRESH_TOKEN_SECRET)
    }catch(err){
        throw new ApiError(401,"Invalid refresh token")
    }

    const user=await User.findById(decoded?._id).select("-password")
    if(!user){
        throw new ApiError(401,"Invalid refresh Token")
    }

    // Only the latest token is valid (they rotate), and it's stored hashed
    if(!matchesStoredHash(refreshToken,user.refreshToken)){
        throw new ApiError(401,"Refresh Token is Expired")
    }

    const {accessToken,refreshToken:newRefreshToken}=await generateRefreshAccessToken(user._id)

    const options={...cookieOptions(),maxAge:SESSION_COOKIE_MAX_AGE}

    return res.status(200).cookie("accessToken",accessToken,options)
    .cookie("refreshToken",newRefreshToken,options)
    .json(
        new ApiResponse(
            200,
            {"accessToken":accessToken},
            "Access Token refreshed successfully"
        )
    )

})

const changePassword=asyncHandler(async(req,res)=>{
    const {oldPassword,newPassword,confirmPassword}=req.body;
    if(!oldPassword || !newPassword || !confirmPassword){
        throw new ApiError(400,"All field is required")
    }
    if(newPassword!==confirmPassword){
        throw new ApiError(400,"Password mismatching")
    }

    if(oldPassword===newPassword){
        throw new ApiError(400,"New password should be different")
    }

    const user=await User.findById(req.user?._id).select("+password")

    if(!user){
        throw new ApiError(404,"user not found")
    }

    const comparedPassword=await user.comparePassword(oldPassword);
    if(!comparedPassword){
        throw new ApiError(400,"Old password is wrong")
    }

    user.password=newPassword;
    user.refreshToken=undefined;
    await user.save()

    const options=cookieOptions()
    return res.status(200).clearCookie("accessToken",options).clearCookie("refreshToken",options).json(
        new ApiResponse(200,
            {},
            "Password changed successfully"
        )
    )
    
})

const getCurrentUser=asyncHandler(async(req,res)=>{
    const user=await User.findById(req.user._id).select("-refreshToken -password")
    if(!user){
        throw new ApiError(404,"User not found")
    }
    return res.status(200).json(
        new ApiResponse(200,
            {user},
            "Current user fetched successfully"
        )
    )
    
})

const resendVerificationOtp=asyncHandler(async(req,res)=>{
    const {email}=req.body;
    if(!email){
        throw new ApiError(400,"Email is required");
    }

    const user=await User.findOne({email});

    // Same reply either way, so this can't be used to find out who has an account
    if(!user || user.isVerified){
        return res.status(200).json(
            new ApiResponse(200,{},"Otp sent Successfully")
        )
    }

    await assertOtpCooldown(user._id);

    const otp=await issueOtp(user._id,"verify");

    await sendEmail(user.email,otpEmail(otp,"verify"));

    return res.status(200).json(
        new ApiResponse(200,{},"Otp sent Successfully")
    )


});

const forgetPassword=asyncHandler(async(req,res)=>{
    const {email}=req.body;
    if(!email){
        throw new ApiError(400,"email not provided")
    }

    const user=await User.findOne({email:email.toLowerCase()})

    // Same reply either way, so this can't be used to find out who has an account
    if(!user){
        return res.status(200).json(
            new ApiResponse(200,{},"Password reset Otp sent successfully")
        )
    }

    await assertOtpCooldown(user._id);

    const otp=await issueOtp(user._id,"reset");

    try {
        await sendEmail(user.email,otpEmail(otp,"reset"))
    } catch (error) {
        await Otp.deleteOne({user:user._id});
        throw new ApiError(500,"Failed to send OTP email")
    }

    res.status(200).json(
        new ApiResponse(200,
            {},
            "Password reset Otp sent successfully"
        )
    )
})

const resetPassword=asyncHandler(async(req,res)=>{
    const {email,otp,newPassword,confirmPassword}=req.body;
    if(!email ||!otp || !newPassword || !confirmPassword){
        throw new ApiError(400,"All fields are required")
    }
    const user=await User.findOne({email:email.toLowerCase()}).select("+password");
    if(newPassword!==confirmPassword){
        throw new ApiError(400,"Password is mismatching")
    }
    if(!user){
        throw new ApiError(400,"OTP expired or not found")
    }

    const otpRecords=await findLiveOtp(user._id,"reset")
    if(!otpRecords){
        throw new ApiError(400,"OTP expired or not found")
    }

    await checkOtp(otpRecords,otp);

    user.password=newPassword;
    user.refreshToken=undefined;
    await user.save();

    await otpRecords.deleteOne({user:user._id});

    const options=cookieOptions()
    return res.status(200).clearCookie("accessToken",options).clearCookie("refreshToken",options).json(
        new ApiResponse(200,
            {},
            "Password reset successfully"
        )
    )
})

// Someone who only has a signed-in session (a shared or stolen laptop) can't take
// over or wipe the account without also knowing the password
const assertCurrentPassword=async(userId,password)=>{
    if(!password){
        throw new ApiError(400,"Enter your current password")
    }
    const user=await User.findById(userId).select("+password")
    if(!user || !(await user.comparePassword(password))){
        throw new ApiError(400,"Current password is wrong")
    }
}

const deleteAccount=asyncHandler(async(req,res)=>{
    await assertCurrentPassword(req.user._id,req.body.password);

    if(await hasOpenDeals(req.user)){
        throw new ApiError(409,"Finish your accepted sponsorships before deleting your account")
    }

    await removeUserData(req.user);

    const deleteUser=await User.findByIdAndDelete(req.user._id);
    //null=falsy
    if(!deleteUser){
        throw new ApiError(404,"User not found")
    }
    
    const options=cookieOptions();
    res.status(200)
    .clearCookie("accessToken",options)
    .clearCookie("refreshToken",options)
    .json(
        new ApiResponse(200,{},"Account deleted successfully")
    );

});

const updateProfile=asyncHandler(async(req,res)=>{
    const {username,email,emailAlerts,currentPassword}=req.body;

    const user=await User.findById(req.user._id);
    if(!user){
        throw new ApiError(404,"User not found");
    }

    if(username){
        const existingUser=await User.findOne({username})
        if(existingUser && existingUser._id.toString()!==user._id.toString()){
            throw new ApiError(400,"Username already taken")
        }

        user.username=username.toLowerCase().trim();
    }

    if(emailAlerts!==undefined){
        user.emailAlerts=emailAlerts;
    }

    const newEmail=email?.toLowerCase().trim();
    const emailChanged=Boolean(newEmail) && newEmail!==user.email;

    if(emailChanged){
        // Whoever controls the email can reset the password, so changing it needs the password
        await assertCurrentPassword(user._id,currentPassword);

        const existingUser=await User.findOne({email:newEmail})
        if(existingUser && existingUser._id.toString()!==user._id.toString()){
            throw new ApiError(400,"Email alredy in use")
        }

        // Send the OTP first: a failed send must not leave the account unverifiable
        const otp=await issueOtp(user._id,"verify");

        try {
            await sendEmail(newEmail,otpEmail(otp,"newEmail"))
        } catch (error) {
            await Otp.deleteMany({user:user._id});
            throw new ApiError(500,"Failed to send OTP email");
        }

        user.email=newEmail;
        user.isVerified=false;
    }

    await user.save();

    const updatedUser=await User.findById(user._id).select("-password -refreshToken");

    return res.status(200).json(
        new ApiResponse(200,
            {user:updatedUser,emailChanged},
            emailChanged?"profile updated. please verify your new email":"profile updated successfully"
        )
    )

    
});

module.exports={registerSponsor,
    registerOrganizer,
    login,
    logout,
    refreshAccessToken,
    changePassword,
    getCurrentUser,
    verifyOtp,
    forgetPassword,
    resetPassword,
    resendVerificationOtp,
    deleteAccount,
    updateProfile
}
