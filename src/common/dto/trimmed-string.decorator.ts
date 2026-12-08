import { applyDecorators } from '@nestjs/common';
import { Transform } from 'class-transformer';
import { IsString, Length } from 'class-validator';

export function TrimmedString(min: number, max: number) {
  return applyDecorators(
    Transform(({ value }: { value: unknown }) => typeof value === 'string' ? value.trim() : value),
    IsString(),
    Length(min, max),
  );
}
