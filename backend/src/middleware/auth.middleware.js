const jwt=require("jsonwebtoken")
const mongoose=require("mongoose")
const {User}=require("../models/user.model.js")
const { asyncHandler } = require("../utility/AsyncHandler.js")
const { ApiError } = require("../utility/ApiError.js")

// The user behind a valid access token, or null. Logging out, changing or resetting
// the password all remove the stored refresh token, so tokens issued before that
// stop working at once instead of lasting until they expire.
const findSignedInUser=async(token)=>{
    let decoded;
    try {
        decoded=jwt.verify(token,process.env.ACCESS_TOKEN_SECRET);
    } catch (error) {
        return null
    }

    // Admin tokens are signed differently and carry no user id
    if(!mongoose.isValidObjectId(decoded?._id)){
        return null
    }

    return User.findOne({_id:decoded._id,refreshToken:{$exists:true}}).select("-password -refreshToken")
}

const verifyJwt=asyncHandler(async(req,res,next)=>{
    const token=req.cookies?.accessToken || req.header("Authorization")?.replace("Bearer ","")
    if(!token){
        throw new ApiError(401,"Unauthorized request")
    }

    const user=await findSignedInUser(token)
    if(!user){
        throw new ApiError(401,"Invalid or Expired Token")
    }

    req.user=user;
    next();
})

module.exports={verifyJwt,findSignedInUser}
