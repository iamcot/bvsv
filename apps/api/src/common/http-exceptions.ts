import { type ArgumentsHost, BadRequestException, Catch, type ExceptionFilter } from '@nestjs/common';
import { BaseExceptionFilter } from '@nestjs/core';
import { ZodError } from 'zod';

/** Lỗi kiểm tra dữ liệu vào (Zod) trả 400 thay vì 500. */
@Catch(ZodError)
export class ZodExceptionFilter extends BaseExceptionFilter implements ExceptionFilter {
  override catch(err: ZodError, host: ArgumentsHost): void {
    super.catch(
      new BadRequestException({
        message: `Dữ liệu không hợp lệ: ${err.issues
          .slice(0, 3)
          .map((i) => `${i.path.join('.') || 'body'} (${i.message})`)
          .join('; ')}`,
        issues: err.issues.map((i) => ({ path: i.path, message: i.message })),
      }),
      host,
    );
  }
}
