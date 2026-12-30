export interface TextToolTranslations {
  // Nav
  navHome: string;
  navWordCount: string;
  navTextCase: string;
  navDiffChecker: string;
  navPasswordGenerator: string;
  // Footer
  freeOnlineTools: string;
  noSignupNoAds: string;
  languageLabel: string;

  // Home
  yourTextToolsAllInOnePlace: string;
  homeSubtitle: string;
  allTools: string;
  textTools: string;
  compare: string;
  utilities: string;

  // Tool labels
  wordCounter: string;
  wordCounterDesc: string;
  textCaseConverter: string;
  textCaseConverterDesc: string;
  diffChecker: string;
  diffCheckerDesc: string;
  passwordGenerator: string;
  passwordGeneratorDesc: string;

  // Word Counter
  countWordsAndCharacters: string;
  enterTextHere: string;
  clear: string;
  results: string;
  wordCountLabel: string;
  characterCount: string;

  // Text Case Tool
  uppercaseAndLowercaseConverter: string;
  convertTextToUppercase: string;
  enterTextHereToConvert: string;
  pleaseEnterValidText: string;
  uppercase: string;
  lowercase: string;
  capitalize: string;
  result: string;

  // Diff Checker
  compareTwoTexts: string;
  originalText: string;
  newText: string;
  pasteOriginalText: string;
  pasteNewModifiedText: string;
  compareBtn: string;
  added: string;
  removed: string;
  unchanged: string;

  // Password Generator
  generateSecurePasswords: string;
  length: string;
  uppercaseAZ: string;
  lowerCaseAz: string;
  numbers09: string;
  symbols: string;
  generatePassword: string;
  generatedPassword: string;
  regenerate: string;
}

export const textTranslations: Record<string, Record<string, string>> = {
  en: {
    // Nav
    navHome: 'Home',
    navWordCount: 'Word Counter',
    navTextCase: 'Text Case',
    navDiffChecker: 'Diff Checker',
    navPasswordGenerator: 'Password Generator',

    // Footer
    freeOnlineTools: 'Free online tools to boost your productivity.',
    noSignupNoAds: '',
    languageLabel: 'Language',

    // Home
    yourTextToolsAllInOnePlace: 'Your text tools, all in one place',
    homeSubtitle:
      'Powerful and simple text utilities to boost your productivity. Count words, change text case, compare documents, and generate secure passwords.',
    allTools: 'All Tools',
    textTools: 'Text Tools',
    compare: 'Compare',
    utilities: 'Utilities',

    // Tool labels
    wordCounter: 'Word Counter',
    wordCounterDesc: 'Count words, characters, sentences and paragraphs in your text',
    textCaseConverter: 'Text Case Converter',
    textCaseConverterDesc: 'Convert text to uppercase, lowercase, title case or sentence case',
    diffChecker: 'Diff Checker',
    diffCheckerDesc: 'Compare two texts and see exactly what changed between them',
    passwordGenerator: 'Password Generator',
    passwordGeneratorDesc: 'Generate secure passwords with custom length and character options',

    // Word Counter
    countWordsAndCharacters: 'Count words and characters in your text.',
    enterTextHere: 'Enter text here...',
    clear: 'Clear',
    results: 'Results:',
    wordCountLabel: 'Word Count',
    characterCount: 'Character Count',

    // Text Case Tool
    uppercaseAndLowercaseConverter: 'Uppercase and Lowercase Converter',
    convertTextToUppercase: 'Convert text to uppercase, lowercase or capitalize.',
    enterTextHereToConvert: 'Enter text here to convert...',
    pleaseEnterValidText: 'Please enter valid text.',
    uppercase: 'UPPERCASE',
    lowercase: 'lowercase',
    capitalize: 'Capitalize',
    result: 'Result:',

    // Diff Checker
    compareTwoTexts: 'Compare two texts and see the differences.',
    originalText: 'Original text',
    newText: 'New text',
    pasteOriginalText: 'Paste original text here...',
    pasteNewModifiedText: 'Paste new/modified text here...',
    compareBtn: 'Compare',
    added: 'added',
    removed: 'removed',
    unchanged: 'unchanged',

    // Password Generator
    generateSecurePasswords: 'Generate secure passwords with custom options.',
    length: 'Length:',
    uppercaseAZ: 'Uppercase (A-Z)',
    lowerCaseAz: 'Lowercase (a-z)',
    numbers09: 'Numbers (0-9)',
    symbols: 'Symbols (!@#$%...)',
    generatePassword: 'Generate Password',
    generatedPassword: 'Generated Password:',
    regenerate: 'Regenerate',
  },
  es: {
    // Nav
    navHome: 'Inicio',
    navWordCount: 'Contador',
    navTextCase: 'Mayúsculas',
    navDiffChecker: 'Comparador',
    navPasswordGenerator: 'Contraseñas',

    // Footer
    freeOnlineTools: 'Herramientas online gratuitas para tu productividad.',
    noSignupNoAds: '',
    languageLabel: 'Idioma',

    // Home
    yourTextToolsAllInOnePlace: 'Tus herramientas de texto, todo en un solo lugar',
    homeSubtitle:
      'Utilidades de texto potentes y simples para aumentar tu productividad. Cuenta palabras, cambia mayúsculas/minúsculas, compara documentos y genera contraseñas seguras.',
    allTools: 'Todas',
    textTools: 'Texto',
    compare: 'Comparar',
    utilities: 'Utilidades',

    // Tool labels
    wordCounter: 'Contador de Palabras',
    wordCounterDesc: 'Cuenta palabras, caracteres, oraciones y párrafos en tu texto',
    textCaseConverter: 'Convertidor de Mayúsculas',
    textCaseConverterDesc: 'Convierte texto a mayúsculas, minúsculas, título o oración',
    diffChecker: 'Comparador de Diferencias',
    diffCheckerDesc: 'Compara dos textos y ve exactamente qué cambió entre ellos',
    passwordGenerator: 'Generador de Contraseñas',
    passwordGeneratorDesc:
      'Genera contraseñas seguras con opciones personalizadas de longitud y caracteres',

    // Word Counter
    countWordsAndCharacters: 'Cuenta palabras y caracteres en tu texto.',
    enterTextHere: 'Escribe tu texto aquí...',
    clear: 'Limpiar',
    results: 'Resultados:',
    wordCountLabel: 'Palabras',
    characterCount: 'Caracteres',

    // Text Case Tool
    uppercaseAndLowercaseConverter: 'Convertidor de Mayúsculas/Minúsculas',
    convertTextToUppercase: 'Convierte texto a mayúsculas, minúsculas o capitaliza.',
    enterTextHereToConvert: 'Escribe el texto aquí para convertir...',
    pleaseEnterValidText: 'Por favor ingresa un texto válido.',
    uppercase: 'MAYÚSCULAS',
    lowercase: 'minúsculas',
    capitalize: 'Capitalizar',
    result: 'Resultado:',

    // Diff Checker
    compareTwoTexts: 'Compara dos textos y ve las diferencias.',
    originalText: 'Texto original',
    newText: 'Texto nuevo',
    pasteOriginalText: 'Pega el texto original aquí...',
    pasteNewModifiedText: 'Pega el texto nuevo/modificado aquí...',
    compareBtn: 'Comparar',
    added: 'añadidos',
    removed: 'eliminados',
    unchanged: 'sin cambios',

    // Password Generator
    generateSecurePasswords: 'Genera contraseñas seguras con opciones personalizadas.',
    length: 'Longitud:',
    uppercaseAZ: 'Mayúsculas (A-Z)',
    lowerCaseAz: 'Minúsculas (a-z)',
    numbers09: 'Números (0-9)',
    symbols: 'Símbolos (!@#$%...)',
    generatePassword: 'Generar Contraseña',
    generatedPassword: 'Contraseña Generada:',
    regenerate: 'Regenerar',
  },
};
