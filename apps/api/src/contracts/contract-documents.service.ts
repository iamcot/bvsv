import { Inject, Injectable, UnprocessableEntityException } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { AuditService } from '../audit/audit.service.js';
import { found } from '../common/http.js';
import { getPrisma } from '../prisma/prisma.js';
import type { AuthContext } from '../scope/auth-context.service.js';
import { contractWhere } from '../scope/scope-where.js';
import { sniffImage } from '../storage/image.js';
import { STORAGE, type Storage } from '../storage/storage.js';

export const MAX_DOC_PER_CONTRACT = 50;

/** Tài liệu đính kèm hợp đồng: PDF (tối đa 30 MB) hoặc ảnh JPEG/PNG (3 MB). Phạm vi theo chi nhánh phụ trách. */
@Injectable()
export class ContractDocumentsService {
  constructor(
    private readonly audit: AuditService,
    @Inject(STORAGE) private readonly storage: Storage,
  ) {}
  private get db() {
    return getPrisma();
  }
  private async contract(a: AuthContext, id: string) {
    return found(await this.db.contract.findFirst({ where: { AND: [{ id }, contractWhere(a.scope)] } }));
  }

  async list(a: AuthContext, contractId: string) {
    await this.contract(a, contractId);
    const rows = await this.db.contractDocument.findMany({
      where: { contractId },
      orderBy: { createdAt: 'desc' },
    });
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      contentType: r.contentType,
      sizeBytes: r.sizeBytes,
      note: r.note,
      createdAt: r.createdAt,
    }));
  }

  async upload(
    a: AuthContext,
    contractId: string,
    body: unknown,
    contentType: string,
    name: string,
    note: string | null,
    ip?: string,
  ) {
    await this.contract(a, contractId);
    const buf = Buffer.isBuffer(body) ? body : null;
    if (!buf?.length) throw new UnprocessableEntityException('Thiếu file (PDF hoặc ảnh JPEG/PNG)');
    const isPdf = contentType.startsWith('application/pdf') && buf.subarray(0, 5).toString() === '%PDF-';
    const img = isPdf ? null : sniffImage(buf);
    if (!isPdf && !img) throw new UnprocessableEntityException('Chỉ nhận file PDF hoặc ảnh JPEG/PNG');
    if (!isPdf && buf.length > 3 * 1024 * 1024)
      throw new UnprocessableEntityException('Ảnh quá lớn (tối đa 3 MB)');
    if ((await this.db.contractDocument.count({ where: { contractId } })) >= MAX_DOC_PER_CONTRACT)
      throw new UnprocessableEntityException(`Mỗi hợp đồng tối đa ${MAX_DOC_PER_CONTRACT} tài liệu`);
    const ext = isPdf ? 'pdf' : img!;
    const type = isPdf ? 'application/pdf' : ext === 'jpg' ? 'image/jpeg' : 'image/png';
    const key = `contract-docs/${contractId}/${randomBytes(9).toString('base64url')}.${ext}`;
    await this.storage.put(key, buf, type);
    const row = await this.db.contractDocument.create({
      data: {
        contractId,
        name: name.slice(0, 190),
        storageKey: key,
        contentType: type,
        sizeBytes: buf.length,
        note,
        uploadedBy: a.user.id,
      },
    });
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'contract.document.add',
      entity: 'contract',
      entityId: contractId,
      after: { documentId: row.id, name: row.name, bytes: buf.length },
      ip,
    });
    return this.list(a, contractId);
  }

  async download(a: AuthContext, contractId: string, docId: string) {
    await this.contract(a, contractId);
    const d = found(await this.db.contractDocument.findFirst({ where: { id: docId, contractId } }));
    const f = found(await this.storage.get(d.storageKey));
    return { ...f, contentType: d.contentType, name: d.name };
  }

  async remove(a: AuthContext, contractId: string, docId: string, ip?: string) {
    await this.contract(a, contractId);
    const d = found(await this.db.contractDocument.findFirst({ where: { id: docId, contractId } }));
    // File trong storage giữ lại (nhật ký vết); chỉ gỡ khỏi hợp đồng.
    await this.db.contractDocument.delete({ where: { id: d.id } });
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'contract.document.remove',
      entity: 'contract',
      entityId: contractId,
      before: { documentId: d.id, name: d.name },
      ip,
    });
    return this.list(a, contractId);
  }
}
