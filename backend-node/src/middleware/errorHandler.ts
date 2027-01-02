import { Request, Response, NextFunction } from 'express';

export const errorHandler = (err: any, req: Request, res: Response, next: NextFunction): void => {
  console.error('Unhandled Server Error:', err);

  if (err?.code === 'LIMIT_FILE_SIZE') {
    const isHostel = String(req.originalUrl || '').includes('/hostels');
    res.status(413).json({
      message: isHostel
        ? 'Uploaded image exceeds the maximum allowed size (25 MB).'
        : 'Uploaded file exceeds the maximum allowed size (5 MB).',
      code: 'FILE_TOO_LARGE',
    });
    return;
  }

  if (err?.code === 'LIMIT_FILE_COUNT') {
    res.status(400).json({
      message: 'Too many files uploaded at once (maximum 10 images).',
      code: 'TOO_MANY_FILES',
    });
    return;
  }

  if (err?.type === 'entity.too.large') {
    res.status(413).json({
      message: 'Request payload is too large.',
      code: 'PAYLOAD_TOO_LARGE',
    });
    return;
  }

  const status = err.statusCode || err.status || 500;
  const message = err.message || 'Something went wrong';

  res.status(status).json({
    message: message,
    ...(err.code ? { code: err.code } : {}),
    ...(err.reasons ? { reasons: err.reasons } : {}),
    ...(err.missing ? { missing: err.missing } : {}),
    ...(err.hostels ? { hostels: err.hostels } : {}),
    details: process.env.NODE_ENV === 'development' ? err.stack : undefined
  });
};
