'use client';

import { useState, type FormEvent } from 'react';
import { trialRequestUrl } from '../lib/contact-whatsapp';

export default function TrialForm() {
  const [error, setError] = useState('');
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const details = { nombre: String(data.get('nombre') || '').trim(), comercio: String(data.get('comercio') || '').trim(), ciudad: String(data.get('ciudad') || '').trim(), email: String(data.get('email') || '').trim(), mensaje: String(data.get('mensaje') || '').trim() };
    if (!details.nombre || !details.comercio) { setError('Completá tu nombre y el nombre del lubricentro.'); return; }
    setError('');
    window.location.assign(trialRequestUrl(details));
  }
  return <section className="trial-request-card" aria-labelledby="trial-form-title"><span className="trial-request-badge">PRUEBA GRATIS · 7 DÍAS</span><h2 id="trial-form-title">Contanos de tu lubricentro</h2><p>Completá tus datos y coordinamos tu acceso por WhatsApp.</p>
    <form className="trial-request-form" onSubmit={submit}>
      <label htmlFor="trial-name">Tu nombre <span>Obligatorio</span></label><input id="trial-name" name="nombre" required maxLength={100} autoComplete="name" placeholder="Nombre y apellido" onChange={() => setError('')} />
      <label htmlFor="trial-business">Nombre del lubricentro <span>Obligatorio</span></label><input id="trial-business" name="comercio" required maxLength={120} autoComplete="organization" placeholder="El nombre de tu comercio" onChange={() => setError('')} />
      <label htmlFor="trial-city">Ciudad <span>Opcional</span></label><input id="trial-city" name="ciudad" maxLength={120} autoComplete="address-level2" placeholder="¿Dónde está tu lubricentro?" />
      <label htmlFor="trial-email">Correo electrónico <span>Opcional</span></label><input id="trial-email" name="email" type="email" maxLength={254} autoComplete="email" placeholder="nombre@ejemplo.com" />
      <label htmlFor="trial-message">¿Qué te gustaría consultar? <span>Opcional</span></label><textarea id="trial-message" name="mensaje" rows={3} maxLength={1000} placeholder="Contanos qué necesitás para tu negocio" />
      {error && <p className="trial-request-error" role="alert">{error}</p>}
      <button type="submit" className="landing-button">Enviar</button>
    </form>
  </section>;
}
