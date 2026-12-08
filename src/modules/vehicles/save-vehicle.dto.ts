import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { Matches } from 'class-validator';
import { TrimmedString } from '../../common/dto/trimmed-string.decorator.js';

export class SaveVehicleDto {
  @ApiProperty({ example: 'MH12AB1234', minLength: 2, maxLength: 16 })
  @Transform(({ value }: { value: unknown }) => typeof value === 'string' ? value.trim().toUpperCase() : value)
  @Matches(/^[A-Z0-9][A-Z0-9-]{1,15}$/)
  plate!: string;

  @ApiProperty({ example: 'Toyota', maxLength: 50 })
  @TrimmedString(1, 50)
  make!: string;

  @ApiProperty({ example: 'Innova', maxLength: 50 })
  @TrimmedString(1, 50)
  model!: string;

  @ApiProperty({ example: 'White', maxLength: 30 })
  @TrimmedString(1, 30)
  color!: string;
}
