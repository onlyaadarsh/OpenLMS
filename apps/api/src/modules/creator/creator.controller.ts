import { Controller, Get, Post, Body, Req, UseGuards } from '@nestjs/common';
import { CreatorService } from './creator.service';
import { JwtAuthGuard } from '../auth/strategy/authGard';
import { Roles } from '../common/decorators/roles.decorator';
import { ApiTags } from '@nestjs/swagger';

@ApiTags('Creator')
@Controller('creator')
@Roles('creator')
@UseGuards(JwtAuthGuard)
export class CreatorController {
  constructor(private readonly creatorService: CreatorService) {}

  @Post('create')
  async createCreator(@Req() req, @Body() payload) {
    return this.creatorService.createCreator(req.user.id, payload);
  }

  @Get('me')
  async getMyCreatorProfile(@Req() req) {
    return this.creatorService.getCreatorByUser(req.user.id);
  }

  @Get('dashboard')
  async getDashboard(@Req() req) {
    return this.creatorService.getCreatorDashboardData(req.user.id);
  }
}
