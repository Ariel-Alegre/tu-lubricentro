'use client';
import { Button, Modal, Tag } from 'antd';
import { PrinterOutlined } from '@ant-design/icons';
import { formatPrice } from '../../lib/products';
import { paymentLabel } from '../../lib/customers';
import type { Sale } from '../../lib/sales';

export default function SaleConfirmation({ sale, onClose, onViewTicket }: { sale: Sale | null; onClose: () => void; onViewTicket: () => void }) {
  const pending = sale?.estado === 'pendiente';
  return <Modal className="sale-confirmation-modal" title="Confirmación de venta" open={Boolean(sale)} onCancel={onClose} centered width={440} footer={<div className="sale-confirmation-actions"><Button type="primary" icon={<PrinterOutlined />} onClick={onViewTicket}>Ver ticket</Button><Button onClick={onClose}>Cerrar</Button></div>}>
    {sale && <div className="sale-confirmation-content" key={sale.id}>
      <div className="sale-confirmation-check" aria-hidden="true"><svg viewBox="0 0 100 100" fill="none"><circle className="sale-confirmation-ring" cx="50" cy="50" r="40" /><path className="sale-confirmation-tick" d="M30 50 44 64 71 36" /></svg></div>
      <h2>{pending ? '¡Venta registrada!' : '¡Venta realizada!'}</h2>
      <p>{pending ? 'La venta quedó registrada y pendiente de cobro.' : 'Los productos y servicios de la venta se registraron correctamente.'}</p>
      <div className="sale-confirmation-summary"><span>Total de la venta</span><strong>{formatPrice(sale.total)}</strong><Tag color={pending ? 'orange' : 'green'}>{pending ? 'Pendiente de pago' : `Pagado · ${paymentLabel(sale.metodoPago)}`}</Tag></div>
      <small>Operación #{sale.id.slice(0, 8).toUpperCase()}</small>
    </div>}
  </Modal>;
}
