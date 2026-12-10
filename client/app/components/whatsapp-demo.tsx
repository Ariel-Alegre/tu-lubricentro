'use client';

import { useState, type FormEvent } from 'react';
import { WhatsAppOutlined } from './landing-icons';
import { customerWhatsAppNumber } from '../lib/service-reminders';
import Link from './static-link';
import './whatsapp-demo.css';

const demoHistoryUrl = 'https://www.tulubricentro.com/historial/demo/';

export default function WhatsAppDemo() {
  const [phone, setPhone] = useState('');
  const [business, setBusiness] = useState('');
  const [error, setError] = useState('');
  const message = [
    'Hola 👋', '',
    `¡Gracias por elegir *${business.trim() || 'Tu lubricentro'}* para realizar el servicio de tu vehículo! 🔧`, '',
    '🚗 *Tu vehículo:* Ford Fiesta',
    '🪪 *Patente:* AB123CD', '',
    '📋 *Consultá tu historial de servicios:*',
    demoHistoryUrl, '',
    'Fue un gusto atenderte. ¡Gracias por confiar en nosotros! 🤝', '',
    'Mensaje de prueba de Tu Lubricentro. Vehículo e historial de ejemplo.',
  ].join('\n');

  const [beforeLink, afterLink] = message.split(demoHistoryUrl);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const number = customerWhatsAppNumber(phone);
    if (!number) { setError('Ingresá un celular válido con código de área. Para otro país, incluí el prefijo internacional.'); return; }
    setError('');
    window.location.assign(`https://api.whatsapp.com/send?phone=${number}&text=${encodeURIComponent(message)}`);
  }

  return <section className="landing-section whatsapp-demo" aria-labelledby="whatsapp-demo-title">
    <div className="landing-container whatsapp-demo-grid">
      <div>
        <span className="landing-eyebrow">UNA MEJOR EXPERIENCIA PARA TUS CLIENTES</span>
        <h2 id="whatsapp-demo-title">Un gracias que<br />sigue acompañando.</h2>
        <p className="whatsapp-demo-intro">Probá enviarte un mensaje como si fueras un cliente de tu lubricentro, con el agradecimiento y el enlace a su historial.</p>
        <form className="landing-contact-form" onSubmit={submit}>
          <label htmlFor="demo-business">Nombre de tu lubricentro <span>Opcional</span></label>
          <input id="demo-business" autoComplete="organization" value={business} maxLength={100} placeholder="El nombre de tu comercio" onChange={event => setBusiness(event.target.value)} />
          <label htmlFor="demo-phone">Tu número de WhatsApp</label>
          <input id="demo-phone" type="tel" autoComplete="tel" inputMode="tel" value={phone} maxLength={30} required placeholder="Ej.: 11 2345 6789" aria-describedby="demo-phone-hint" aria-invalid={Boolean(error)} onChange={event => { setPhone(event.target.value); setError(''); }} />
          <small id="demo-phone-hint">Argentina: código de área y número, sin 0 ni 15. Tu número no se guarda.</small>
          {error && <p className="landing-contact-error" role="alert">{error}</p>}
          <button className="landing-button" type="submit"><WhatsAppOutlined /> Probar en mi WhatsApp</button>
          <p className="whatsapp-demo-note">Se abrirá WhatsApp con el mensaje listo para que lo envíes a tu número.</p>
        </form>
      </div>
      <div className="whatsapp-demo-preview">
        <div className="whatsapp-demo-heading"><WhatsAppOutlined /><div><strong>{business.trim() || 'Tu lubricentro'}</strong><span>Vista previa · mensaje de ejemplo</span></div></div>
        <div className="whatsapp-demo-bubble">{beforeLink}<Link href="/historial/demo">{demoHistoryUrl}</Link>{afterLink}</div>
        <div className="whatsapp-demo-history" id="historial-demo">
          <span className="landing-eyebrow">HISTORIAL DE EJEMPLO</span>
          <h3>Ford Fiesta · AB123CD</h3>
          <strong>🔧 Cambio de aceite y filtro</strong>
          <p>Aceite 10W-40 y filtro de aceite · 80.000 km</p>
          <small>Esta prueba usa datos ficticios. En tu panel, cada cliente recibe el enlace a su historial real.</small>
          <Link className="whatsapp-demo-history-link" href="/historial/demo">Ver historial de ejemplo →</Link>
        </div>
      </div>
    </div>
  </section>;
}
