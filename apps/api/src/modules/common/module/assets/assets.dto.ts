import { IsNotEmpty } from 'class-validator';

export class createAssetDto {
  @IsNotEmpty({ message: 'name is required' })
  name: string;

  @IsNotEmpty({ message: 'url is required' })
  url: string;

  @IsNotEmpty({ message: 'storage is required' })
  storage: string;

  @IsNotEmpty({ message: 'size is required' })
  size: number;

  @IsNotEmpty({ message: 'type is required' })
  type: string;

  @IsNotEmpty({ message: 'key is required' })
  key: string;

  @IsNotEmpty({ message: 'userId is required' })
  userId: string;
}
