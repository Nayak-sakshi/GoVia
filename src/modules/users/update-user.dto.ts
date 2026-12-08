import { ApiProperty } from '@nestjs/swagger';
import { TrimmedString } from '../../common/dto/trimmed-string.decorator.js';

export class UpdateUserDto {
  @ApiProperty({ minLength: 1, maxLength: 100 })
  @TrimmedString(1, 100)
  name!: string;
}
