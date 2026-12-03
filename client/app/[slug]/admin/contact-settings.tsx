'use client';
import { apiFetch as fetch } from '../../lib/static-api';

import { Alert, Button, Card, Form, Input } from 'antd';
import { WhatsAppOutlined } from '@ant-design/icons';
import { useEffect, useState } from 'react';
import { useRouter } from '../../lib/static-navigation';
import type { Tenant } from '../../lib/tenant-session';

export default function ContactSettings({ slug, telefono, onUpdate }: { slug: string; telefono: string; onUpdate: (tenant: Tenant) => void }) {
  const [form] = Form.useForm<{ telefono: string }>();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const router = useRouter();
  useEffect(() => {
    if (!form.isFieldsTouched()) form.setFields([{ name: 'telefono', value: telefono, touched: false }]);
  }, [telefono, form]);

  async function save(values: { telefono: string }) {
    setSaving(true); setError(''); setSaved(false);
    try {
      const response = await fetch(`/api/tenant/${slug}/contact`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(values) });
      const data = await response.json();
      if (response.status === 401 || response.status === 403) { router.replace('/login/admin?reason=revoked'); router.refresh(); return; }
      if (!response.ok) throw new Error(data.message || 'No se pudo guardar el número');
      onUpdate(data); form.setFields([{ name: 'telefono', value: data.telefono, touched: false }]); setSaved(true);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'No se pudo guardar el número'); }
    finally { setSaving(false); }
  }

  return <Card className="tenant-contact-settings" title={<><WhatsAppOutlined /> WhatsApp del comercio</>} style={{ marginBottom: 24 }}>
    <p style={{ color: '#718096', lineHeight: 1.6 }}>Los botones de WhatsApp de tu perfil enviarán las consultas a este celular. También será tu teléfono de contacto.</p>
    {error && <Alert type="error" showIcon title={error} style={{ marginBottom: 16 }} />}
    {saved && <Alert type="success" showIcon title="WhatsApp actualizado" style={{ marginBottom: 16 }} />}
    <Form form={form} layout="vertical" initialValues={{ telefono }} onFinish={save} onValuesChange={() => setSaved(false)} disabled={saving}>
      <Form.Item name="telefono" label="Número de celular" extra="Argentina: código de área sin 0 ni 15 (ej. 1161234567). Internacional: +5491161234567." rules={[{ required: true, whitespace: true, message: 'Ingresá el celular de tu comercio' }, { max: 40 }]}>
        <Input type="tel" autoComplete="tel" placeholder="1161234567" />
      </Form.Item>
      <Button type="primary" htmlType="submit" loading={saving} block>Guardar WhatsApp</Button>
    </Form>
  </Card>;
}
