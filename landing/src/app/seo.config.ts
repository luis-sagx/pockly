import type { SeoConfig } from '@pockly/shared';

const BASE_URL = 'https://pockly.uk';
const OG_IMAGE = `${BASE_URL}/og-image.png`;

export const landingSeoConfig: SeoConfig = {
  baseUrl: BASE_URL,
  ogImage: OG_IMAGE,
  siteName: 'Pockly',
  pageConfigs: {
    '': {
      title: 'Pockly - Free Online Tools for Daily Productivity',
      description:
        'Free online tools for text, JSON, images, URLs, calculators, and personal productivity.',
      keywords: 'online tools, productivity tools, JSON tools, image tools, text tools',
      ogImage: OG_IMAGE,
      canonicalUrl: BASE_URL,
    },
    'about': {
      title: 'About Pockly - Free Online Tools',
      description:
        'Learn what Pockly is, why every tool is free, how your data is handled in the browser, and who builds and maintains the toolkit.',
      ogImage: OG_IMAGE,
      canonicalUrl: `${BASE_URL}/about`,
    },
    'contact': {
      title: 'Contact - Pockly',
      description:
        'Get in touch with the Pockly team: report a bug, request a new tool, or send feedback.',
      ogImage: OG_IMAGE,
      canonicalUrl: `${BASE_URL}/contact`,
    },
    'privacy': {
      title: 'Privacy Policy - Pockly',
      description:
        'How Pockly handles your data: local browser processing, cookies, advertising, and your rights.',
      ogImage: OG_IMAGE,
      canonicalUrl: `${BASE_URL}/privacy`,
    },
    'terms': {
      title: 'Terms of Use - Pockly',
      description:
        'The terms that apply when you use Pockly and its free online tools.',
      ogImage: OG_IMAGE,
      canonicalUrl: `${BASE_URL}/terms`,
    },
    'text': {
      title: 'Text Tools - Free Online Text Utilities',
      description: 'Free online text tools: word counter, text case converter, diff checker and password generator.',
      keywords: 'text tools, word counter, text case, diff checker, password generator',
      ogImage: OG_IMAGE,
      canonicalUrl: `${BASE_URL}/text`,
    },
    'text/word-count': {
      title: 'Word Counter - Free Online Word Count Tool',
      description: 'Free online word counter. Count words, characters, sentences, and paragraphs instantly. No registration required.',
      keywords: 'word counter, character counter, online word count, text analyzer',
      ogImage: OG_IMAGE,
      canonicalUrl: `${BASE_URL}/text/word-count`,
    },
    'text/text-case': {
      title: 'Text Case Converter - UPPERCASE lowercase Title Case',
      description: 'Convert text between uppercase, lowercase, title case, sentence case, and more. Free online text case converter.',
      keywords: 'text case, uppercase, lowercase, title case, converter',
      ogImage: OG_IMAGE,
      canonicalUrl: `${BASE_URL}/text/text-case`,
    },
    'text/diff-checker': {
      title: 'Diff Checker - Compare Text Online Free',
      description: 'Compare two text blocks side-by-side. Highlight differences. Free online text diff tool.',
      keywords: 'diff checker, text compare, text diff, compare tool',
      ogImage: OG_IMAGE,
      canonicalUrl: `${BASE_URL}/text/diff-checker`,
    },
    'text/password-generator': {
      title: 'Password Generator - Create Secure Passwords',
      description: 'Generate secure passwords online with custom length and character options. Free password generator.',
      keywords: 'password generator, secure password, random password',
      ogImage: OG_IMAGE,
      canonicalUrl: `${BASE_URL}/text/password-generator`,
    },
    '404': {
      title: 'Not Found - Pockly',
      description: 'Page not found.',
      noindex: true,
      ogImage: OG_IMAGE,
      canonicalUrl: `${BASE_URL}/404`,
    },
  // Spanish pages (/es/...)
  'es': {
    title: 'Pockly - Herramientas Online Gratis para tu Día a Día',
    description: 'Herramientas online gratis para texto, JSON, imágenes, URLs, calculadoras y productividad personal.',
    keywords: 'herramientas online, herramientas gratis, herramientas json, herramientas de imagen, herramientas de texto',
    ogImage: OG_IMAGE,
    canonicalUrl: `${BASE_URL}/es`,
  },
    'es/text': {
      title: 'Herramientas de Texto Online Gratis',
      description: 'Herramientas de texto gratis: contador de palabras, conversor, comparador y generador de contraseñas.',
      keywords: 'herramientas de texto, contador de palabras, comparador de textos, generador de contraseñas',
      ogImage: OG_IMAGE,
      canonicalUrl: `${BASE_URL}/es/text`,
    },
    'es/text/word-count': {
      title: 'Contador de Palabras Online Gratis',
      description: 'Contador de palabras online gratis. Cuenta palabras, caracteres, frases y párrafos al instante. Sin registro.',
      keywords: 'contador de palabras, contador de caracteres, contar palabras online',
      ogImage: OG_IMAGE,
      canonicalUrl: `${BASE_URL}/es/text/word-count`,
    },
    'es/text/text-case': {
      title: 'Conversor de Mayúsculas y Minúsculas Online',
      description: 'Convierte texto entre mayúsculas, minúsculas, tipo título, tipo frase y más. Conversor online gratis.',
      keywords: 'mayusculas y minusculas, convertir mayusculas, conversor de texto',
      ogImage: OG_IMAGE,
      canonicalUrl: `${BASE_URL}/es/text/text-case`,
    },
    'es/text/diff-checker': {
      title: 'Comparador de Textos Online - Encontrar Diferencias',
      description: 'Compara dos bloques de texto lado a lado. Resalta las diferencias. Gratis.',
      keywords: 'comparador de textos, comparar textos, diferencias entre textos',
      ogImage: OG_IMAGE,
      canonicalUrl: `${BASE_URL}/es/text/diff-checker`,
    },
    'es/text/password-generator': {
      title: 'Generador de Contraseñas Seguras Online',
      description: 'Genera contraseñas seguras online con longitud y caracteres personalizables. Gratis.',
      keywords: 'generador de contraseñas, contraseña segura, contraseña aleatoria',
      ogImage: OG_IMAGE,
      canonicalUrl: `${BASE_URL}/es/text/password-generator`,
    },
  'es/about': {
    title: 'Sobre Pockly - Herramientas Online Gratis',
    description: 'Descubre qué es Pockly, por qué todas las herramientas son gratis, cómo se procesan tus datos en el navegador y quién lo mantiene.',
    ogImage: OG_IMAGE,
    canonicalUrl: `${BASE_URL}/es/about`,
  },
  'es/contact': {
    title: 'Contacto - Pockly',
    description: 'Contacta con el equipo de Pockly: reporta un error, pide una nueva herramienta o envía sugerencias.',
    ogImage: OG_IMAGE,
    canonicalUrl: `${BASE_URL}/es/contact`,
  },
  'es/privacy': {
    title: 'Política de Privacidad - Pockly',
    description: 'Cómo maneja Pockly tus datos: procesamiento local en el navegador, cookies, publicidad y tus derechos.',
    ogImage: OG_IMAGE,
    canonicalUrl: `${BASE_URL}/es/privacy`,
  },
  'es/terms': {
    title: 'Términos de Uso - Pockly',
    description: 'Los términos que aplican al usar Pockly y sus herramientas online gratuitas.',
    ogImage: OG_IMAGE,
    canonicalUrl: `${BASE_URL}/es/terms`,
  },
  'es/404': {
    title: 'Página No Encontrada - Pockly',
    description: 'La página que buscas no existe.',
    noindex: true,
  },
  },
};
