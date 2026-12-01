const { z } = require("zod");

const username = z.string({ error: "Username is required" }).trim().toLowerCase()
    .min(3, "Username must be at least 3 characters")
    .max(30, "Username must be 30 characters or fewer");

const email = z.string({ error: "Email is required" }).trim().toLowerCase()
    .email("Enter a valid email");

// bcrypt ignores everything after the first 72 bytes, so longer passwords would only
// look stronger than they are
const BCRYPT_MAX_BYTES = 72;

// Only new passwords are checked for length, so older accounts can still log in
const newPassword = z.string({ error: "Password is required" })
    .min(8, "Password must be at least 8 characters")
    .max(128, "Password must be 128 characters or fewer")
    .refine((value) => Buffer.byteLength(value, "utf8") <= BCRYPT_MAX_BYTES, "Password must be 72 characters or fewer");

const existingPassword = z.string({ error: "Password is required" })
    .min(1, "Password is required")
    .max(128, "Password must be 128 characters or fewer");

const otp = z.string({ error: "OTP is required" }).trim()
    .regex(/^\d{6}$/, "OTP must be 6 digits");

const registerSchema = z.object({ username, email, password: newPassword });

const loginSchema = z.object({ username, password: existingPassword });

const emailSchema = z.object({ email });

const verifyOtpSchema = z.object({ email, otp });

const resetPasswordSchema = z.object({
    email,
    otp,
    newPassword,
    confirmPassword: existingPassword
});

const changePasswordSchema = z.object({
    oldPassword: existingPassword,
    newPassword,
    confirmPassword: existingPassword
});

// The current password is only needed when the email changes (checked in the controller)
const updateProfileSchema = z.object({
    username: username.optional(),
    email: email.optional(),
    emailAlerts: z.boolean().optional(),
    currentPassword: existingPassword.optional()
});

const deleteAccountSchema = z.object({ password: existingPassword });

const adminLoginSchema = z.object({
    username: z.string({ error: "Username is required" }).min(1, "Username is required").max(128),
    password: z.string({ error: "Password is required" }).min(1, "Password is required").max(128)
});

const adminNameSchema = z.object({
    name: z.string({ error: "Name is required" }).trim().min(1, "Name is required").max(60, "Name must be 60 characters or fewer")
});

module.exports = {
    registerSchema,
    loginSchema,
    emailSchema,
    verifyOtpSchema,
    resetPasswordSchema,
    changePasswordSchema,
    updateProfileSchema,
    deleteAccountSchema,
    adminLoginSchema,
    adminNameSchema
};
