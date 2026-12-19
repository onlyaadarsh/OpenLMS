import React from 'react';
import { CertificateVerificationView } from '@/components/certificates/CertificateVerificationView';
import { fetchPublicCertificateVerification } from '@/lib/server/tenant-api';

export default async function TenantCertificateVerifyPage({
  params,
}: {
  params: Promise<{ tenant: string; credentialId: string }>;
}) {
  const { credentialId } = await params;
  const credential = await fetchPublicCertificateVerification(credentialId);

  return <CertificateVerificationView credential={credential} />;
}
