const { rateLimit } = require("express-rate-limit");

const limiter = (windowMinutes, limit, message, options = {}) => rateLimit({
    windowMs: windowMinutes * 60 * 1000,
    limit,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    message: { success: false, message },
    ...options
});

// Password and OTP guesses
const authLimiter = limiter(15, 20, "Too many attempts. Please try again in 15 minutes.");

// Every request here sends an email, so it also protects the daily email quota
const emailLimiter = limiter(60, 10, "Too many requests. Please try again later.");

// Only a request carrying an email can send one, so the alerts switch isn't limited
const emailChangeLimiter = limiter(60, 10, "Too many requests. Please try again later.", {
    skip: (req) => req.body?.email === undefined
});

// Each prediction uses up to 3 Groq calls from a shared daily quota. Runs after
// verifyJwt, so the limit is per user rather than per IP. Reading a saved analysis
// makes no Groq call, so it isn't counted.
const predictionLimiter = limiter(10, 20, "Prediction limit reached. Please try again in a few minutes.", {
    keyGenerator: (req) => req.user._id.toString(),
    skip: (req) => req.query.savedOnly === "1"
});

const TOO_FAST = "Too many requests. Please slow down and try again in a few minutes.";
const READ_METHODS = ["GET", "HEAD", "OPTIONS"];

// A ceiling for everything, far above what a person clicking around needs
const apiLimiter = limiter(15, 1000, TOO_FAST);

// Actions that change data: offers, counters and confirmations also send emails,
// so this protects the daily email quota and the database
const writeLimiter = limiter(15, 300, TOO_FAST, {
    skip: (req) => READ_METHODS.includes(req.method)
});

// Every upload is stored on Cloudinary, which has a free-plan storage limit
const uploadLimiter = limiter(60, 40, "Too many uploads. Please try again in an hour.");

module.exports = { authLimiter, emailLimiter, emailChangeLimiter, predictionLimiter, apiLimiter, writeLimiter, uploadLimiter };
