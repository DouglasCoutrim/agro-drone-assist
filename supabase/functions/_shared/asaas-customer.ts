// Cliente da empresa (tenant) na conta Asaas da plataforma.
// Reaproveita o vínculo salvo em `organizations.asaas_customer_id`, procura por CPF/CNPJ
// e e-mail e, se não existir, cria com os dados completos do cadastro do tenant.
const onlyDigits = (value: unknown) => (typeof value === 'string' ? value.replace(/\D/g, '') : '');

const texto = (value: unknown) => (typeof value === 'string' && value.trim() ? value.trim() : null);

const validEmail = (value: unknown) => {
  const email = texto(value);
  return email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : null;
};

const validCpfCnpj = (value: unknown) => {
  const digits = onlyDigits(value);
  return digits.length === 11 || digits.length === 14 ? digits : null;
};

export interface OrgCustomerContact {
  id: string;
  name: string;
  email: string | null;
  cpfCnpj: string | null;
  phone: string | null;
  mobilePhone: string | null;
  address: string | null;
  addressNumber: string | null;
  complement: string | null;
  province: string | null;
  postalCode: string | null;
  asaasCustomerId: string | null;
}

/** Dados de contato/endereço do tenant usados no cliente Asaas (fallback em empresa_config/profiles). */
export async function loadOrgContact(admin: any, orgId: string): Promise<OrgCustomerContact | null> {
  const { data: org } = await admin
    .from('organizations')
    .select('id, name, telefone, celular, email_contato, documento, cep, endereco, numero, complemento, bairro, cidade, owner_id, asaas_customer_id')
    .eq('id', orgId)
    .maybeSingle();
  if (!org) return null;

  const [{ data: profile }, { data: cfg }] = await Promise.all([
    admin.from('profiles').select('email, nome, telefone').eq('id', org.owner_id).maybeSingle(),
    admin.from('empresa_config').select('cnpj, telefone').eq('organization_id', org.id).maybeSingle(),
  ]);

  const cepDigits = onlyDigits(org.cep);

  return {
    id: org.id,
    name: String(org.name || profile?.nome || '').trim(),
    email: validEmail(org.email_contato) ?? validEmail(profile?.email),
    cpfCnpj: validCpfCnpj(org.documento) ?? validCpfCnpj(cfg?.cnpj),
    phone: onlyDigits(org.telefone || cfg?.telefone) || null,
    mobilePhone: onlyDigits(org.celular) || onlyDigits(profile?.telefone) || null,
    address: texto(org.endereco),
    addressNumber: texto(org.numero),
    complement: texto(org.complemento),
    province: texto(org.bairro),
    postalCode: cepDigits.length === 8 ? cepDigits : null,
    asaasCustomerId: org.asaas_customer_id ? String(org.asaas_customer_id) : null,
  };
}

/** Payload de `POST /customers` do Asaas; `externalReference` é sempre `org:<id>`. */
export function customerPayloadFromContact(src: OrgCustomerContact): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    name: src.name,
    externalReference: `org:${src.id}`,
  };
  if (src.email) payload.email = src.email;
  if (src.cpfCnpj) payload.cpfCnpj = src.cpfCnpj;
  if (src.mobilePhone) payload.mobilePhone = src.mobilePhone;
  if (src.phone) payload.phone = src.phone;
  if (src.address) payload.address = src.address;
  if (src.addressNumber) payload.addressNumber = src.addressNumber;
  if (src.complement) payload.complement = src.complement;
  if (src.province) payload.province = src.province;
  if (src.postalCode) payload.postalCode = src.postalCode;
  return payload;
}

export interface EnsureCustomerResult {
  id: string | null;
  error: string | null;
}

/**
 * Garante o cliente da empresa na conta Asaas da plataforma:
 * 1) usa o vínculo de `organizations.asaas_customer_id`;
 * 2) senão procura por CPF/CNPJ e depois por e-mail;
 * 3) senão cria com `customerPayloadFromContact` e grava o vínculo.
 */
export async function ensurePlatformCustomer(
  admin: any,
  asaas: { base: string; chave: string },
  orgId: string,
): Promise<EnsureCustomerResult> {
  const contact = await loadOrgContact(admin, orgId);
  if (!contact) return { id: null, error: 'Empresa não encontrada.' };
  if (!contact.name) return { id: null, error: 'Empresa sem nome cadastrado.' };
  if (contact.asaasCustomerId) return { id: contact.asaasCustomerId, error: null };

  const headers = { access_token: asaas.chave, 'Content-Type': 'application/json' };
  let foundId: string | null = null;

  if (contact.cpfCnpj) {
    const byDoc = await fetch(`${asaas.base}/customers?cpfCnpj=${contact.cpfCnpj}&limit=1`, { headers })
      .then((r) => r.json())
      .catch(() => null);
    if (byDoc?.data?.[0]?.id) foundId = String(byDoc.data[0].id);
  }
  if (!foundId && contact.email) {
    const byEmail = await fetch(`${asaas.base}/customers?email=${encodeURIComponent(contact.email)}&limit=1`, { headers })
      .then((r) => r.json())
      .catch(() => null);
    if (byEmail?.data?.[0]?.id) foundId = String(byEmail.data[0].id);
  }
  if (!foundId) {
    const created = await fetch(`${asaas.base}/customers`, {
      method: 'POST',
      headers,
      body: JSON.stringify(customerPayloadFromContact(contact)),
    }).then((r) => r.json()).catch(() => null);
    if (!created?.id) {
      const detalhe = created?.errors?.[0]?.description || 'Não foi possível cadastrar o cliente no Asaas.';
      return { id: null, error: detalhe };
    }
    foundId = String(created.id);
  }

  await admin.from('organizations').update({
    asaas_customer_id: foundId,
    asaas_customer_synced_at: new Date().toISOString(),
    asaas_customer_error: null,
  }).eq('id', orgId).is('asaas_customer_id', null);

  return { id: foundId, error: null };
}
