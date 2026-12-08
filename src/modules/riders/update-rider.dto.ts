import { ApiProperty } from '@nestjs/swagger';
import { Matches, ValidateIf } from 'class-validator';

export class UpdateRiderDto {
  @ApiProperty({ type: String, nullable: true, example: '+919876543210' })
  @ValidateIf((_: object, value: unknown) => value !== null)
  @Matches(/^\+[1-9]\d{7,14}$/, { message: 'phone must be an international number starting with +' })
  phone!: string | null;
}
