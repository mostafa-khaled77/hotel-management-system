const validationError = require('../utils/validationError');

const validateRequest = (schema, property = 'body') => {
    return (req, res, next) => {
        const { error, value } = schema.validate(req[property] ?? {}, {
            abortEarly: false,
        });
        if (error) {
            return next(validationError(error));
        }
        res.locals.validatedData = value;
        next();
    };
};
module.exports = validateRequest;
