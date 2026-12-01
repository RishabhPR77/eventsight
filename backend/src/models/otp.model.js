const mongoose=require("mongoose")

const otpSchema=new mongoose.Schema({
    user:{
        type:mongoose.Schema.Types.ObjectId,
        ref:"User",
        required:true,
        index:true
    },
    // Stored as a SHA-256 hash, never the code itself
    otp:{
        type:String,
        required:true
    },
    // A code sent to verify an email can't be used to reset a password, or the other way round
    purpose:{
        type:String,
        enum:["verify","reset"],
        required:true
    },
    expiresAt:{
        type:Date,
        required:true
    },
    attempts:{
        type:Number,
        default:0
    }
},{timestamps:true})

otpSchema.index(
    {expiresAt:1},{expireAfterSeconds:0}
)

const Otp=mongoose.model("Otp",otpSchema)
module.exports={Otp}