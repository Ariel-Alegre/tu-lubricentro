import { WhatsAppOutlined } from './landing-icons';
import { contactWhatsApp } from '../lib/contact-whatsapp';
import './landing-contact.css';

export default function LandingWhatsApp() {
  return <a className="landing-floating-whatsapp" href={`${contactWhatsApp}?text=${encodeURIComponent('Hola, quiero consultar sobre Tu Lubricentro.')}`} target="_blank" rel="noopener noreferrer" aria-label="Contactanos por WhatsApp" title="Escribinos por WhatsApp"><WhatsAppOutlined /></a>;
}
