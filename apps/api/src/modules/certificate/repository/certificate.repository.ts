import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Certificate, CertificateDocument } from '../schemas/certificate.schema';

@Injectable()
export class CertificateRepository {
  constructor(
    @InjectModel(Certificate.name)
    private readonly certificateModel: Model<CertificateDocument>,
  ) {}

  async findByCredentialIdPublic(
    credentialId: string,
  ): Promise<CertificateDocument | null> {
    return this.certificateModel
      .findOne({
        credential_id: credentialId.trim().toUpperCase(),
      })
      .setOptions({ bypassTenantCheck: true });
  }

  async findByCredentialIdInTenant(
    tenantId: string,
    credentialId: string,
  ): Promise<CertificateDocument | null> {
    return this.certificateModel.findOne({
      tenant_id: new Types.ObjectId(tenantId),
      credential_id: credentialId.trim().toUpperCase(),
    });
  }

  async findByEnrollment(
    tenantId: string,
    enrollmentId: Types.ObjectId | string,
  ): Promise<CertificateDocument | null> {
    return this.certificateModel.findOne({
      tenant_id: new Types.ObjectId(tenantId),
      enrollment_id: new Types.ObjectId(String(enrollmentId)),
    });
  }

  async listByUserInTenant(tenantId: string, userId: string) {
    return this.certificateModel
      .find({
        tenant_id: new Types.ObjectId(tenantId),
        user_id: new Types.ObjectId(userId),
      })
      .sort({ issued_at: -1 })
      .lean();
  }

  async listByTenant(tenantId: string, limit = 50) {
    return this.certificateModel
      .find({ tenant_id: new Types.ObjectId(tenantId) })
      .sort({ issued_at: -1 })
      .limit(limit)
      .lean();
  }

  async createCertificate(
    data: Partial<Certificate>,
  ): Promise<CertificateDocument> {
    const doc = new this.certificateModel(data);
    return doc.save();
  }

  async saveCertificate(doc: CertificateDocument): Promise<CertificateDocument> {
    return doc.save();
  }
}
