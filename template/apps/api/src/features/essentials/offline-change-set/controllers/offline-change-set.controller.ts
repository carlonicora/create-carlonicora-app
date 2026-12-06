import {
  type AuthenticatedRequest,
  JwtAuthGuard,
  ModuleACL,
  OfflineChangeSetPostDTO,
  OfflineChangeSetService,
  offlineChangeSetMeta,
} from "@carlonicora/nestjs-neo4jsonapi";
import { ModuleId } from "@{{name}}/shared";
import { Body, Controller, Post, Req, Res, UseGuards } from "@nestjs/common";
import type { FastifyReply } from "fastify";

/**
 * Receives every change a user made offline, in one request, and hands it to
 * the library service, which runs each change through the app's own route
 * (and so through that route's own guards and checks). Only write routes
 * marked @OfflineReplayable() are run; every other change is answered
 * could-not-apply.
 *
 * The permission area is Auth (every signed-in member): each change is then
 * checked by the section of the route it runs through. An app whose offline
 * data belongs to one business section can swap it for that section.
 *
 * No @CacheInvalidate: this route writes nothing itself; each injected route
 * invalidates its own cache.
 */
@UseGuards(JwtAuthGuard)
@ModuleACL({ module: ModuleId.Auth })
@Controller()
export class OfflineChangeSetController {
  constructor(private readonly offlineChangeSetService: OfflineChangeSetService) {}

  @Post(offlineChangeSetMeta.endpoint)
  async create(
    @Req() request: AuthenticatedRequest,
    @Res() reply: FastifyReply,
    @Body() body: OfflineChangeSetPostDTO,
  ) {
    const response = await this.offlineChangeSetService.apply({ data: body.data, request });
    reply.send(response);
  }
}
