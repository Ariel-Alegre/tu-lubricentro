'use client';
import { apiFetch as fetch } from '../../lib/static-api';
import { Alert, Button, Modal, Space, Table, Upload } from 'antd';
import { DownloadOutlined, UploadOutlined } from '@ant-design/icons';
import { useState } from 'react';
import { useRouter } from '../../lib/static-navigation';
import type { Product } from '../../lib/products';
import { maxProductExcelBytes, maxProductImportRows, productWorkbook, readProductWorkbook, type ImportProduct } from '../../lib/product-excel';

export default function ProductExcel({ slug, products, disabled, onImported }: { slug: string; products: Product[]; disabled: boolean; onImported: () => void }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<ImportProduct[]>([]);
  const [errors, setErrors] = useState<string[]>([]);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  async function download(template = false) {
    setBusy(true); setError('');
    try {
      const buffer = await productWorkbook(template ? [] : products);
      const url = URL.createObjectURL(new Blob([new Uint8Array(buffer)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
      const anchor = document.createElement('a'); anchor.href = url; anchor.download = `${slug}-${template ? 'plantilla' : 'productos'}.xlsx`; anchor.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch { setError('No se pudo generar el archivo Excel'); }
    finally { setBusy(false); }
  }
  async function read(file: File) {
    setBusy(true); setError(''); setNotice(''); setRows([]); setErrors([]);
    try {
      if (!/\.xlsx$/i.test(file.name) || file.size > maxProductExcelBytes) throw new Error('Elegí un archivo Excel .xlsx de hasta 20 MB');
      const result = await readProductWorkbook(await file.arrayBuffer());
      setRows(result.products); setErrors(result.errors); setWarnings(result.warnings); setOpen(true);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'No se pudo leer el archivo Excel'); }
    finally { setBusy(false); }
    return Upload.LIST_IGNORE;
  }
  async function confirm() {
    setBusy(true); setError('');
    try {
      const body = JSON.stringify({ products: rows });
      if (new Blob([body]).size > 8 * 1024 * 1024) throw new Error('Los datos de los productos superan el máximo de 8 MB por envío. Dividí la lista en archivos más pequeños.');
      const response = await fetch(`/api/tenant/${slug}/products/import`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body });
      const data = await response.json();
      if (response.status === 401 || response.status === 403) { router.replace('/login/admin?reason=revoked'); router.refresh(); return; }
      if (!response.ok) throw new Error(data.message || 'No se pudo importar el archivo');
      setOpen(false); setRows([]); setNotice(`Importación completada: ${data.created} productos nuevos y ${data.updated} actualizados.`); onImported();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'No se pudo importar el archivo'); }
    finally { setBusy(false); }
  }
  const newCount = rows.filter((row) => !row.id).length;
  return <div className="tenant-excel">
    <Space wrap>
      <Button icon={<DownloadOutlined />} onClick={() => download()} disabled={disabled || busy}>Exportar Excel</Button>
      <Upload accept=".xlsx" beforeUpload={read} showUploadList={false} disabled={disabled || busy}><Button icon={<UploadOutlined />} loading={busy} disabled={disabled || busy}>Importar Excel</Button></Upload>
      <Button type="link" onClick={() => download(true)} disabled={busy}>Descargar plantilla</Button>
    </Space>
    <p>Excel .xlsx de hasta 20 MB · hasta {maxProductImportRows.toLocaleString('es-AR')} productos por archivo.</p>
    {notice && <Alert type="success" showIcon title={notice} closable />}
    {error && !open && <Alert type="error" showIcon title={error} />}
    <Modal title="Importar productos desde Excel" width={900} open={open} onCancel={() => { if (!busy) { setOpen(false); setError(''); } }} onOk={confirm} confirmLoading={busy} okButtonProps={{ disabled: Boolean(errors.length) || !rows.length }} cancelButtonProps={{ disabled: busy }} closable={!busy} mask={{ closable: !busy }} okText="Confirmar importación" cancelText="Cancelar">
      <p>Revisá los datos antes de guardar. Las filas sin ID crean productos; con ID actualizan los existentes. El stock se reemplaza por la cantidad indicada. Los productos que no estén en el archivo y las fotos existentes se conservan.</p>
      <p><strong>{newCount} nuevos · {rows.length - newCount} para actualizar</strong></p>
      {error && <Alert type="error" showIcon title={error} />}
      {!!warnings.length && <Alert type="warning" showIcon title={`${warnings.length} observaciones: revisá los cambios antes de confirmar`} description={<ul>{warnings.slice(0, 20).map((message) => <li key={message}>{message}</li>)}{warnings.length > 20 && <li>Y {warnings.length - 20} observaciones más. Los códigos originales se conservan en la descripción.</li>}</ul>} />}
      {!!errors.length && <Alert type="error" showIcon title="Corregí el archivo y volvé a importarlo. No se guardó ningún cambio." description={<ul>{errors.slice(0, 20).map((message) => <li key={message}>{message}</li>)}{errors.length > 20 && <li>Y {errors.length - 20} errores más.</li>}</ul>} />}
      <Table dataSource={rows.map((row, index) => ({ ...row, key: index }))} size="small" pagination={{ pageSize: 8 }} scroll={{ x: 650 }} columns={[
        { title: 'Acción', render: (_, row) => row.id ? 'Actualizar' : 'Crear' },
        { title: 'Nombre', dataIndex: 'nombre' }, { title: 'Marca', dataIndex: 'marca' }, { title: 'Modelo / referencia', dataIndex: 'modelo' }, { title: 'Compatibilidad', dataIndex: 'compatibilidad', ellipsis: true }, { title: 'Código', dataIndex: 'barcode' }, { title: 'Descripción', dataIndex: 'descripcion', ellipsis: true },
        { title: 'Costo (ARS)', dataIndex: 'costo' }, { title: 'Precio (ARS)', dataIndex: 'precio' }, { title: 'Stock', dataIndex: 'stock' },
      ]} />
    </Modal>
  </div>;
}
