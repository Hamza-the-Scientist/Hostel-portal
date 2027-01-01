import { Request, Response, NextFunction } from 'express';

export const errorHandler = (err: any, req: Request, res: Response, next: NextFunction): void => {
  console.error('Unhandled Server Error:', err);

  if (err?.code === 'LIMIT_FILE_SIZE') {
    res.status(400).json({ message: 'Uploaded file exceeds the maximum allowed size (5 MB).' });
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
