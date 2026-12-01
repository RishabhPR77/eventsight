const crypto = require("crypto");

// Refresh tokens and OTPs are stored only as this hash, so someone who reads the
// database can't sign in with what they find there
const hashSecret = (value) => crypto.createHash("sha256").update(String(value)).digest("hex");

// Compares two values in constant time, so the response time doesn't reveal how
// many characters of a guess were right. Hashing first makes the lengths equal.
const secretsMatch = (a, b) => {
    if (typeof a !== "string" || typeof b !== "string") return false;
    return crypto.timingSafeEqual(Buffer.from(hashSecret(a)), Buffer.from(hashSecret(b)));
};

// For a value stored with hashSecret: does this plain value match it?
const matchesStoredHash = (plain, storedHash) =>
    typeof storedHash === "string" && secretsMatch(hashSecret(plain), storedHash);

module.exports = { hashSecret, secretsMatch, matchesStoredHash };
