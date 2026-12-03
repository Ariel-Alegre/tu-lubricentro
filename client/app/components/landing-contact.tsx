'use client';

import { useState, type FormEvent } from 'react';
import { contactMessageUrl } from '../lib/contact-whatsapp';
import './landing-contact.css';

export default function LandingContact() {
  const [error, setError] = useState('');

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const nombre = String(data.get('nombre') || '').trim();
    const comercio = String(data.get('comercio') || '').trim();
    const mensaje = String(data.get('mensaje') || '').trim();
    if (!nombre || !mensaje) { setError('Completá tu nombre y contanos en qué podemos ayudarte.'); return; }
    setError('');
    window.location.assign(contactMessageUrl(nombre, comercio, mensaje));
  }

  return <section className="landing-section landing-contact" id="contactanos" aria-labelledby="contact-title"><div className="landing-container landing-contact-grid">
    <div className="landing-contact-copy"><span className="landing-eyebrow">CONVERSEMOS</span><h2 id="contact-title">Tu próxima mejora<br />empieza con un hola.</h2><p>¿Querés sumar tu lubricentro o conocer más del sistema? Contanos qué necesitás y lo charlamos por WhatsApp.</p></div>
    <form className="landing-contact-form" onSubmit={submit}>
      <label htmlFor="contact-name">Tu nombre <span>Obligatorio</span></label><input id="contact-name" name="nombre" autoComplete="name" maxLength={100} required placeholder="¿Cómo te llamás?" onChange={() => setError('')} />
      <label htmlFor="contact-business">Nombre del lubricentro <span>Opcional</span></label><input id="contact-business" name="comercio" autoComplete="organization" maxLength={120} placeholder="El nombre de tu comercio" />
      <label htmlFor="contact-message">¿En qué podemos ayudarte? <span>Obligatorio</span></label><textarea id="contact-message" name="mensaje" maxLength={2000} required rows={5} placeholder="Quiero conocer el sistema para mi lubricentro..." onChange={() => setError('')} />
      {error && <p className="landing-contact-error" role="alert">{error}</p>}
      <button className="landing-button" type="submit">Enviar</button>
    </form>
  </div></section>;
}
