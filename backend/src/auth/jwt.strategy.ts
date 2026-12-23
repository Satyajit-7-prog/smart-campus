import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { PrismaService } from '../prisma/prisma.service';
import { rolePolicies, normalizeRole } from '../rbac/rbac';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(private readonly prisma: PrismaService) {
    const secret = process.env.JWT_SECRET;
    if (!secret) {
      throw new Error('JWT_SECRET environment variable is required.');
    }
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: secret,
    });
  }

  async validate(payload: { sub: string; email: string; role: string; identifier?: string }) {
    if (!payload?.sub) {
      throw new UnauthorizedException('Invalid authentication token.');
    }

    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      include: {
        student: true,
        faculty: true,
        hod: true,
      },
    });

    if (!user || !user.isActive) {
      throw new UnauthorizedException('User account not found or disabled.');
    }

    const roleKey = normalizeRole(user.role);
    const policyPermissions = rolePolicies[roleKey]?.permissions || [];
    const explicitPermissions = Array.isArray(user.permissions) ? user.permissions : [];
    const mergedPermissions = Array.from(new Set([...policyPermissions, ...explicitPermissions]));

    return {
      id: user.id,
      email: user.email,
      identifier: user.identifier,
      name: user.name,
      role: user.role,
      roleKey,
      department: user.department,
      detail: user.detail,
      permissions: mergedPermissions,
      student: user.student,
      faculty: user.faculty,
      hod: user.hod,
    };
  }
}
