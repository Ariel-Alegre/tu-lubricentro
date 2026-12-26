'use client';
import { useState } from 'react';
import { Button, Space, Tag, Tooltip, Modal, Input, Alert, message } from 'antd';
import { CloudSyncOutlined, DownloadOutlined, ReloadOutlined, LinkOutlined } from '@ant-design/icons';
import { refreshDesktopStatus, useDesktopStatus } from '../lib/desktop';

export default function DesktopControls() {
  const status = useDesktopStatus();
  const [busy, setBusy] = useState('');
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  if (typeof window === 'undefined' || !window.TU_LUBRICENTRO_DESKTOP) return null;
  async function action(name: 'backup' | 'restore' | 'sync') {
    setBusy(name);
    try {
      const result = await window.TU_LUBRICENTRO_DESKTOP![name]();
      if (name === 'backup' && result) message.success('Copia de seguridad guardada');
      refreshDesktopStatus();
    } catch (cause) { message.error(cause instanceof Error ? cause.message : 'No se pudo completar la operación'); }
    finally { setBusy(''); }
  }
  async function link() {
    setBusy('link'); setError('');
    try { await window.TU_LUBRICENTRO_DESKTOP!.activate(email, password); setPassword(''); setOpen(false); refreshDesktopStatus(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'No se pudo vincular'); }
    finally { setBusy(''); }
  }
  return <div style={{ padding: '10px 20px', background: '#fff', borderBottom: '1px solid #e1e8ef', display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}>
    <Space><Tag color="blue">Datos guardados en esta PC</Tag><Tooltip title={status?.message || 'Verificando historial online'}><Tag color={status?.online && status.historyEnabled ? 'green' : 'default'}>{status?.online && status.historyEnabled ? 'Historial online conectado' : 'Modo local'}</Tag></Tooltip></Space>
    <Space wrap><Button size="small" icon={<CloudSyncOutlined />} loading={busy === 'sync'} disabled={Boolean(busy)} onClick={() => action('sync')}>Sincronizar historial</Button><Button size="small" icon={<LinkOutlined />} disabled={Boolean(busy)} onClick={() => setOpen(true)}>Vincular online</Button><Button size="small" icon={<DownloadOutlined />} disabled={Boolean(busy)} loading={busy === 'backup'} onClick={() => action('backup')}>Guardar copia</Button><Button size="small" icon={<ReloadOutlined />} disabled={Boolean(busy)} onClick={() => action('restore')}>Restaurar copia</Button></Space>
    {status?.planDisabled && <Alert style={{ width: '100%' }} type="warning" showIcon title="Hablá con tu proveedor y actualizá tu plan" description="Tu plan de pago único no incluye el historial online, QR ni WhatsApp. Podés habilitarlos con el adicional de $8.000 por mes." />}
    <Modal title="Vincular historial online y QR" open={open} onCancel={() => { if (!busy) { setOpen(false); setPassword(''); } }} onOk={link} okText="Vincular" cancelText="Cancelar" confirmLoading={busy === 'link'}>
      <p>Usá el acceso de este comercio que te entregó el administrador. La vinculación envía únicamente el historial público de los vehículos.</p>
      {error && <Alert type="error" title={error} />}
      <label>Correo<Input type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="username" /></label>
      <label>Contraseña<Input.Password value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="current-password" /></label>
    </Modal>
  </div>;
}
