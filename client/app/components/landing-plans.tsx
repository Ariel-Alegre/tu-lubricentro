import Link from './static-link';
import { CheckOutlined, CloseOutlined, CloudOutlined, DesktopOutlined, QrcodeOutlined, WhatsAppOutlined } from './landing-icons';
import { contactWhatsApp } from '../lib/contact-whatsapp';

const plans = [
  {
    id: 'escritorio', name: 'Escritorio', icon: <DesktopOutlined />, tag: 'SIN ABONO MENSUAL',
    description: 'Instalado en tu PC, para organizar el trabajo de tu lubricentro.',
    price: '$100.000', frequency: 'pago único', extra: 'Sin pagos mensuales',
    storage: 'Tus datos se guardan en tu PC.',
    message: 'Hola 👋 Me interesa el plan Escritorio de Tu Lubricentro, de $100.000 por única vez, sin abono mensual. ¿Me ayudás a empezar?',
  },
  {
    id: 'escritorio-historial', name: 'Escritorio + historial', icon: <QrcodeOutlined />, tag: 'TU PC + CLIENTES CONECTADOS',
    description: 'La gestión en tu PC y el historial de cada vehículo disponible online.',
    price: '$100.000', frequency: 'pago único', extra: '+ $8.000 por mes',
    storage: 'La gestión queda en tu PC. Solo el historial público se sincroniza online.',
    message: 'Hola 👋 Me interesa el plan Escritorio + historial de Tu Lubricentro: $100.000 de pago único más $8.000 por mes por el historial online y QR. ¿Me ayudás a empezar?',
  },
  {
    id: 'web', name: 'Web completo', icon: <CloudOutlined />, tag: 'GESTIÓN Y PRESENCIA ONLINE',
    description: 'Tu sistema online, tu perfil público y acceso desde distintos dispositivos.',
    price: '$20.000', frequency: 'por mes', extra: 'Sin pago inicial',
    storage: 'Tus datos se guardan online. Ingresá desde tu PC, celular o tablet.',
    message: 'Hola 👋 Me interesa el plan Web completo de Tu Lubricentro, de $20.000 por mes, con perfil público, historial online y acceso desde distintos dispositivos. ¿Me ayudás a empezar?',
  },
] as const;

const features = [
  { label: 'Clientes, vehículos y servicios', included: [true, true, true] },
  { label: 'Historial interno por patente', included: [true, true, true] },
  { label: 'Productos, stock y ventas', included: [true, true, true] },
  { label: 'Estadísticas e ingresos', included: [true, true, true] },
  { label: 'Excel, etiquetas y tickets', included: [true, true, true] },
  { label: 'Trabajar sin Internet', included: [true, true, false] },
  { label: 'Historial online y QR para tus clientes', included: [false, true, true] },
  { label: 'WhatsApp con enlace al historial', included: [false, true, true] },
  { label: 'Aparecer en nuestra web de lubricentros', included: [false, false, true] },
  { label: 'Perfil público con productos y servicios', included: [false, false, true] },
  { label: 'Acceder desde distintos dispositivos', included: [false, false, true] },
] as const;

export default function LandingPlans({ standalone = false }: { standalone?: boolean }) {
  const Heading = standalone ? 'h1' : 'h2';
  return <section className="landing-section landing-plans" id="planes" aria-labelledby="landing-plans-title">
    <div className="landing-container">
      <div className="landing-section-heading landing-plans-heading">
        <span className="landing-eyebrow">ELEGÍ CÓMO QUERÉS TRABAJAR</span>
        <Heading id="landing-plans-title">Un plan para tu lubricentro.</Heading>
        <p>En tu PC o desde cualquier dispositivo. Compará lo que incluye cada opción y elegí la que mejor se adapta a tu negocio.</p>
      </div>
      <div className="landing-plans-grid">
        {plans.map((plan, index) => <article key={plan.id} className={`landing-plan${plan.id === 'web' ? ' landing-plan-featured' : ''}`} aria-labelledby={`plan-${plan.id}-title`}>
          <div className="landing-plan-heading">
            <div className="landing-plan-topline"><span className="landing-plan-icon" aria-hidden="true">{plan.icon}</span>{plan.id === 'web' && <span className="landing-plan-badge">Más completo</span>}</div>
            <span className="landing-plan-kicker">{plan.tag}</span>
            <h3 id={`plan-${plan.id}-title`}>{plan.name}</h3>
            <p>{plan.description}</p>
          </div>
          <div className="landing-plan-price">
            <div><strong>{plan.price}</strong><span>{plan.frequency}</span></div>
            <span className={`landing-plan-extra${plan.id === 'escritorio-historial' ? ' landing-plan-monthly' : ''}`}>{plan.extra}</span>
            <small>Pesos argentinos · ARS</small>
          </div>
          <ul className="landing-plan-features" aria-label={`Funciones del plan ${plan.name}`}>
            {features.map((feature) => <li key={feature.label} className={feature.included[index] ? 'is-included' : 'is-excluded'}>
              <span className="landing-plan-status" role="img" aria-label={feature.included[index] ? 'Incluido' : 'No incluido'}>{feature.included[index] ? <CheckOutlined aria-hidden="true" /> : <CloseOutlined aria-hidden="true" />}</span>
              <span>{feature.label}</span>
            </li>)}
          </ul>
          <div className="landing-plan-footer">
            <p>{plan.storage}</p>
            <a className={`landing-button${plan.id !== 'web' ? ' landing-button-secondary' : ''}`} href={`${contactWhatsApp}?text=${encodeURIComponent(plan.message)}`} target="_blank" rel="noopener noreferrer" aria-label={`Consultar el plan ${plan.name} por WhatsApp`}><WhatsAppOutlined /> Quiero este plan</a>
          </div>
        </article>)}
      </div>
      <div className="landing-plans-notes"><p><strong>Planes de escritorio:</strong> funcionan en la PC donde instalás el sistema. La primera vinculación necesita Internet. El plan con historial online también necesita conexión para sincronizar los servicios; tus clientes pueden consultar lo ya sincronizado aunque tu PC esté apagada.</p><p><strong>Plan Web:</strong> requiere Internet e incluye tu perfil con productos, servicios, horarios, ubicación y contacto.</p></div>
      <div className="landing-plans-trial"><span>¿Querés conocer el sistema antes de elegir?</span><Link href="/prueba-gratis" className="landing-text-link">Probalo gratis</Link></div>
    </div>
  </section>;
}
