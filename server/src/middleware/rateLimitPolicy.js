import rateLimit, { ipKeyGenerator } from 'express-rate-limit';

const OBJECT_ID_REGEX = /^[0-9a-fA-F]{24}$/;

export const ipKey = (req) => (req?.ip ? ipKeyGenerator(req.ip) : 'unknown');

export const userOrIpKey = (req) => req?.user?._id?.toString() || req?.user?.id || ipKey(req);

export const formSubmissionKey = (req) => {
  const rawFormId = req?.params?.formId;
  const formKey =
    typeof rawFormId === 'string' && OBJECT_ID_REGEX.test(rawFormId) ? rawFormId : 'invalid';
  return `${formKey}:${ipKey(req)}`;
};

export const authenticatedFormKey = (req) => {
  const userKey = req?.user?._id?.toString() || req?.user?.id || 'anon';
  const rawFormId = req?.params?.formId;
  const formKey =
    typeof rawFormId === 'string' && OBJECT_ID_REGEX.test(rawFormId) ? rawFormId : 'invalid';
  return `${userKey}:${formKey}:${ipKey(req)}`;
};

export const createRateLimitHandler =
  (message = 'Too many requests, please try again later.') =>
  (req, res, _next, options) => {
    const retryAfterHeader = res.getHeader('Retry-After');
    const parsedHeader = retryAfterHeader !== undefined ? parseInt(retryAfterHeader, 10) : NaN;
    const retryAfter =
      !Number.isNaN(parsedHeader) && parsedHeader > 0
        ? parsedHeader
        : Math.ceil((options?.windowMs ?? 60 * 1000) / 1000);

    if (retryAfterHeader === undefined) {
      res.setHeader('Retry-After', String(retryAfter));
    }

    const requestId = req?.id || req?.requestId;
    res.status(429).json({
      success: false,
      message,
      retryAfter,
      ...(requestId ? { requestId } : {})
    });
  };

export const createRateLimiter = ({
  windowMs,
  max,
  envVar,
  testMax,
  keyGenerator,
  message,
  skip,
  ...rest
}) => {
  let resolvedMax = max;
  if (process.env.NODE_ENV === 'test' && testMax !== undefined) {
    resolvedMax = testMax;
  } else if (envVar && process.env[envVar]) {
    const parsed = parseInt(process.env[envVar], 10);
    if (!Number.isNaN(parsed) && parsed > 0) {
      resolvedMax = parsed;
    }
  }

  return rateLimit({
    windowMs,
    max: resolvedMax,
    standardHeaders: true,
    legacyHeaders: false,
    ...(keyGenerator ? { keyGenerator } : {}),
    ...(skip ? { skip } : {}),
    handler: createRateLimitHandler(message),
    ...rest
  });
};
