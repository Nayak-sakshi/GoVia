import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsDefined, IsEnum, IsInt, IsNumber, IsObject, IsUUID, Max, Min, ValidateIf, ValidateNested } from 'class-validator';
import { PaginationDto } from '../../common/dto/pagination.dto.js';
import { TrimmedString } from '../../common/dto/trimmed-string.decorator.js';
import { RideStatus } from '../../infrastructure/database/generated/client.js';

class RideLocationDto {
  @ApiProperty({ maxLength: 200, example: 'Pune Railway Station' })
  @TrimmedString(1, 200)
  address!: string;

  @ApiProperty({ minimum: -90, maximum: 90, example: 18.5288 })
  @IsNumber()
  @Min(-90)
  @Max(90)
  latitude!: number;

  @ApiProperty({ minimum: -180, maximum: 180, example: 73.8744 })
  @IsNumber()
  @Min(-180)
  @Max(180)
  longitude!: number;
}

export class BookRideDto {
  @ApiProperty({ type: RideLocationDto })
  @IsDefined()
  @IsObject()
  @ValidateNested()
  @Type(() => RideLocationDto)
  pickup!: RideLocationDto;

  @ApiProperty({ type: RideLocationDto })
  @IsDefined()
  @IsObject()
  @ValidateNested()
  @Type(() => RideLocationDto)
  dropoff!: RideLocationDto;
}

export class CreateBookingDto extends BookRideDto {
  @ApiPropertyOptional({ minimum: 0, description: 'Book only if the server fare matches this INR amount in paise.' })
  @ValidateIf((_: object, value: unknown) => value !== undefined)
  @IsInt()
  @Min(0)
  @Max(2147483647)
  expectedTotalPaise?: number;
}

export class AssignRideDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID('4')
  driverId!: string;
}

export class ListRidesDto extends PaginationDto {
  @ApiPropertyOptional({ enum: RideStatus })
  @ValidateIf((_: object, value: unknown) => value !== undefined)
  @IsEnum(RideStatus)
  status?: RideStatus;
}
