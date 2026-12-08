import { defaultRadiusMeters } from './nearby-drivers.query.js';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsInt, IsNumber, Max, Min } from 'class-validator';

export class DriverLocationDto {
  @ApiProperty({ minimum: -90, maximum: 90 })
  @IsNumber()
  @Min(-90)
  @Max(90)
  latitude!: number;

  @ApiProperty({ minimum: -180, maximum: 180 })
  @IsNumber()
  @Min(-180)
  @Max(180)
  longitude!: number;
}

function numericQuery() {
  return Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' && value.trim() !== '' ? Number(value) : value);
}

export class NearbyDriversDto extends DriverLocationDto {
  @numericQuery()
  declare latitude: number;

  @numericQuery()
  declare longitude: number;

  @ApiPropertyOptional({ default: defaultRadiusMeters, minimum: 1, maximum: 50000 })
  @numericQuery()
  @IsInt()
  @Min(1)
  @Max(50000)
  radiusMeters = defaultRadiusMeters;

  @ApiPropertyOptional({ default: 20, minimum: 1, maximum: 100 })
  @numericQuery()
  @IsInt()
  @Min(1)
  @Max(100)
  limit = 20;
}
