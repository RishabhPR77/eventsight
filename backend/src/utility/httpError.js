const FILE_ERRORS = {
    LIMIT_FILE_SIZE: "Image must be 5 MB or smaller",
    LIMIT_FILE_COUNT: "Only one image can be uploaded",
    LIMIT_UNEXPECTED_FILE: "Unexpected file upload"
};

// Turns any thrown error into the status and message that are safe to send
const toHttpError = (err) => {
    // Body parser errors quote the broken input back, so give a plain message instead
    if (err.type === "entity.parse.failed") {
        return { statusCode: 400, message: "Invalid request body" };
    }
    if (err.code === 11000) {
        return { statusCode: 400, message: "Record already exists with this data." };
    }
    if (err.name === "MulterError") {
        return { statusCode: 400, message: FILE_ERRORS[err.code] || "File upload failed" };
    }
    if (err.name === "ValidationError") {
        const first = Object.values(err.errors || {})[0];
        return { statusCode: 400, message: first?.message || "Invalid data" };
    }
    if (err.name === "CastError") {
        return { statusCode: 400, message: "Invalid value" };
    }

    const { statusCode } = err;
    // Server errors stay hidden unless the message was written for users
    if (typeof statusCode === "number" && statusCode >= 100 && (statusCode < 500 || err.expose)) {
        return { statusCode, message: err.message };
    }

    // Internal details stay in the logs in production
    const message = process.env.NODE_ENV === "production"
        ? "Something went wrong. Please try again."
        : err.message || "Internal server error";
    return { statusCode: typeof statusCode === "number" ? statusCode : 500, message };
};

module.exports = { toHttpError };
