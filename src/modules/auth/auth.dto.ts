import { Transform } from 'class-transformer';
import { IsEmail, IsIn, IsString, Length, MaxLength } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';
import { TrimmedString } from '../../common/dto/trimmed-string.decorator.js';
import { Role } from '../../infrastructure/database/generated/client.js';

export function normalizeEmail(value: string): string {
  return value.trim().toLowerCase();
}

export class CredentialsDto {
  @ApiProperty({ example: 'rider@example.com', maxLength: 254 })
  @Transform(({ value }: { value: unknown }) => typeof value === 'string' ? normalizeEmail(value) : value)
  @IsEmail()
  @MaxLength(254)
  email!: string;

  @ApiProperty({ minLength: 12, maxLength: 128, writeOnly: true, format: 'password' })
  @IsString()
  @Length(12, 128)
  password!: string;
}

export class RegisterDto extends CredentialsDto {
  @ApiProperty({ minLength: 1, maxLength: 100 })
  @TrimmedString(1, 100)
  name!: string;

  @ApiProperty({ enum: [Role.RIDER, Role.DRIVER] })
  @IsIn([Role.RIDER, Role.DRIVER])
  role!: typeof Role.RIDER | typeof Role.DRIVER;
}

export class CreateAdminDto extends CredentialsDto {
  @TrimmedString(1, 100)
  name!: string;
}
