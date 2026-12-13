import { Language } from '../types';

export interface TranslationSchema {
  appName: string;
  nav: {
    capture: string;
    edit: string;
    cardA4: string;
    export: string;
    ocr: string;
    sync: string;
  };
  header: {
    pagesCount: (n: number) => string;
    guideBtn: string;
    langToggle: string;
    syncBtn: string;
  };
  capture: {
    title: string;
    modeSingle: string;
    modeBatch: string;
    modeIdCard: string;
    idStepFront: string;
    idStepBack: string;
    shutter: string;
    switchCamera: string;
    flashOn: string;
    flashOff: string;
    uploadFiles: string;
    sampleBtn: string;
    samplesTitle: string;
    sampleDocName: string;
    sampleDocDesc: string;
    sampleIdFrontName: string;
    sampleIdFrontDesc: string;
    sampleIdBackName: string;
    sampleIdBackDesc: string;
    loadBothIdSamples: string;
    cameraUnavailableTitle: string;
    cameraUnavailableDesc: string;
    retryCamera: string;
    batchStripTitle: string;
    goToEdit: string;
    goToCardA4: string;
    rotate: string;
    delete: string;
    moveEarlier: string;
    moveLater: string;
    capturedToast: string;
  };
  edit: {
    noPageTitle: string;
    noPageDesc: string;
    goCapture: string;
    tabPerspective: string;
    tabClean: string;
    tabRetouch: string;
    tabWatermark: string;
    autoDetect: string;
    resetCorners: string;
    applyCrop: string;
    dragCornersHint: string;
    filterPureOriginal: string;
    filterOriginal: string;
    filterEnhanced: string;
    filterGrayscale: string;
    filterBW: string;
    shadowRemoval: string;
    glareReduction: string;
    brightness: string;
    contrast: string;
    sharpness: string;
    resetAdjustments: string;
    toolErase: string;
    toolBlur: string;
    brushSize: string;
    undoStroke: string;
    clearStrokes: string;
    retouchHint: string;
    watermarkEnable: string;
    watermarkText: string;
    watermarkOpacity: string;
    watermarkPreset1: string;
    watermarkPreset2: string;
    watermarkPreset3: string;
    pageActions: string;
    assignFront: string;
    assignBack: string;
    processing: string;
  };
  cardA4: {
    title: string;
    subtitle: string;
    frontSlot: string;
    backSlot: string;
    selectPage: string;
    noneSelected: string;
    captureFront: string;
    captureBack: string;
    layoutVertical: string;
    layoutHorizontal: string;
    layoutCustom: string;
    cutGuides: string;
    calibrationTitle: string;
    scalePercent: string;
    cardWidthMm: string;
    cardHeightMm: string;
    resetStandard: string;
    dragTip: string;
    exportCardPdf: string;
    printCardA4: string;
    a4Label: string;
    actualSizeNote: string;
  };
  exportPdf: {
    title: string;
    sourceLabel: string;
    sourcePages: string;
    sourceCardA4: string;
    fileNameLabel: string;
    compressionTitle: string;
    levelHighTitle: string;
    levelHighDesc: string;
    levelMedTitle: string;
    levelMedDesc: string;
    levelPrintTitle: string;
    levelPrintDesc: string;
    estimatedSize: string;
    baselineSize: string;
    actualSizeLabel: string;
    savingsLabel: string;
    calculating: string;
    downloadPdf: string;
    saveToArchive: string;
    sharePdf: string;
    printNow: string;
    noPagesWarning: string;
    exportSuccess: string;
    savedOfflineNote: string;
    autoSyncedNote: string;
    queuedSyncNote: string;
    shareUnsupported: string;
    recompressSectionTitle: string;
    recompressDesc: string;
    recompressBtn: string;
    recompressedSuccess: string;
    noSavedPdfs: string;
  };
  ocr: {
    title: string;
    subtitle: string;
    selectPageLabel: string;
    extractCurrent: string;
    extractAll: string;
    extracting: string;
    editorPlaceholder: string;
    copyText: string;
    copied: string;
    exportDocx: string;
    saveWordOffline: string;
    rtlToggle: string;
    clearText: string;
    previewImage: string;
    errorTitle: string;
    errorNoKey: string;
    errorGeneric: string;
    manualFallbackHint: string;
    charCount: (n: number) => string;
    savedWordToast: string;
  };
  sync: {
    title: string;
    sectionGoogleTitle: string;
    sectionGoogleSubtitle: string;
    signInGoogle: string;
    startDemoSync: string;
    signOut: string;
    connectedAs: string;
    demoTag: string;
    folderLabel: string;
    folderPathValue: string;
    networkOnline: string;
    networkOffline: string;
    simulateOfflineLabel: string;
    autoSyncLabel: string;
    autoSyncDesc: string;
    manualSyncDesc: string;
    clientIdTitle: string;
    clientIdPlaceholder: string;
    clientIdHint: string;
    saveConfig: string;
    configSaved: string;
    demoModeToggle: string;
    queueTitle: string;
    syncAllNow: string;
    syncingNow: string;
    emptyArchive: string;
    statusLocal: string;
    statusQueued: string;
    statusSyncing: string;
    statusSynced: string;
    statusError: string;
    uploadOneTap: string;
    downloadBtn: string;
    recompressBtn: string;
    recompressTargetSmall: string;
    recompressTargetMedium: string;
    deleteBtn: string;
    savedCountLabel: (n: number) => string;
    queuedCountLabel: (n: number) => string;
    authErrorClientId: string;
  };
  guide: {
    title: string;
    step1Title: string;
    step1Desc: string;
    step2Title: string;
    step2Desc: string;
    step3Title: string;
    step3Desc: string;
    step4Title: string;
    step4Desc: string;
    step5Title: string;
    step5Desc: string;
    close: string;
  };
}

export const translations: Record<Language, TranslationSchema> = {
  ar: {
    appName: 'الإدريسي سكان',
    nav: {
      capture: 'تصوير',
      edit: 'تنظيف',
      cardA4: 'بطاقة A4',
      export: 'تصدير PDF',
      ocr: 'نص و Word',
      sync: 'السحابة والسجل',
    },
    header: {
      pagesCount: (n: number) => `${n} ${n === 1 ? 'صفحة' : n === 2 ? 'صفحتان' : n <= 10 ? 'صفحات' : 'صفحة'}`,
      guideBtn: 'دليل الاستخدام',
      langToggle: 'English',
      syncBtn: 'Google والمزامنة',
    },
    capture: {
      title: 'ماسح المستندات والبطاقات',
      modeSingle: 'صفحة واحدة',
      modeBatch: 'تصوير متعدد',
      modeIdCard: 'بطاقة (وجه/ظهر)',
      idStepFront: 'وجّه الكاميرا لالتقاط وجه البطاقة',
      idStepBack: 'وجّه الكاميرا لالتقاط ظهر البطاقة',
      shutter: 'التقاط',
      switchCamera: 'تبديل الكاميرا',
      flashOn: 'إضاءة مفعّلة',
      flashOff: 'إضاءة',
      uploadFiles: 'اختيار من المعرض',
      sampleBtn: 'صور تجريبية جاهزة',
      samplesTitle: 'جرّب التطبيق بصور واقعية جاهزة',
      sampleDocName: 'مستند عربي وإنجليزي مائل مع ظل',
      sampleDocDesc: 'لاختبار قص المنظور وإزالة الخيال واستخراج النص',
      sampleIdFrontName: 'وجه بطاقة شخصية (تجريبي)',
      sampleIdFrontDesc: 'مقاس قياسي جاهز لتنسيق A4 بحجم 1:1',
      sampleIdBackName: 'ظهر بطاقة شخصية (تجريبي)',
      sampleIdBackDesc: 'لإكمال الوجه والظهر في صفحة واحدة',
      loadBothIdSamples: 'إضافة الوجه والظهر معاً وتنسيق A4',
      cameraUnavailableTitle: 'الكاميرا غير متاحة حالياً',
      cameraUnavailableDesc: 'يمكنك منح الإذن للكاميرا أو اختيار صور من جهازك أو تجربة الصور الجاهزة مباشرة.',
      retryCamera: 'إعادة محاولة الكاميرا',
      batchStripTitle: 'الصفحات الملتقطة',
      goToEdit: 'تعديل وتنظيف',
      goToCardA4: 'تنسيق البطاقة A4',
      rotate: 'تدوير 90°',
      delete: 'حذف',
      moveEarlier: 'تقديم',
      moveLater: 'تأخير',
      capturedToast: 'تمت إضافة الصفحة بنجاح',
    },
    edit: {
      noPageTitle: 'لا توجد صفحة محددة بعد',
      noPageDesc: 'التقط صورة بالكاميرا أو ارفع مستنداً من المعرض للبدء في التنظيف والقص.',
      goCapture: 'الانتقال إلى التصوير',
      tabPerspective: 'قص المنظور',
      tabClean: 'التنظيف والفلاتر',
      tabRetouch: 'رتوش وتمويه',
      tabWatermark: 'علامة مائية',
      autoDetect: 'تحديد الحواف تلقائياً',
      resetCorners: 'إعادة التلقائي',
      applyCrop: 'اعتماد القص والمتابعة',
      dragCornersHint: 'اسحب النقاط الأربع لتطابق زوايا الورقة أو البطاقة',
      filterPureOriginal: 'أصل الصورة',
      filterOriginal: 'الأصلي + إزالة الظلال',
      filterEnhanced: 'ألوان محسّنة',
      filterGrayscale: 'رمادي للأرشيف',
      filterBW: 'أبيض وأسود للطباعة',
      shadowRemoval: 'إزالة الظلال وتبييض الورق',
      glareReduction: 'تقليل اللمعان والانعكاس',
      brightness: 'السطوع',
      contrast: 'التباين',
      sharpness: 'الوضوح والحدة',
      resetAdjustments: 'إعادة التلقائي',
      toolErase: 'ممحاة البقع والشوائب',
      toolBlur: 'تمويه بيانات حساسة',
      brushSize: 'حجم الفرشاة',
      undoStroke: 'تراجع',
      clearStrokes: 'مسح الكل',
      retouchHint: 'مرّر إصبعك أو المؤشر فوق البقع لإزالتها أو فوق الأرقام لتمويهها',
      watermarkEnable: 'تفعيل العلامة المائية',
      watermarkText: 'نص العلامة المائية',
      watermarkOpacity: 'الشفافية',
      watermarkPreset1: 'للتقديم فقط',
      watermarkPreset2: 'نسخة طبق الأصل',
      watermarkPreset3: 'سري - للاستخدام الرسمي',
      pageActions: 'تعيين الصفحة كبطاقة:',
      assignFront: 'وجه البطاقة',
      assignBack: 'ظهر البطاقة',
      processing: 'جاري المعالجة...',
    },
    cardA4: {
      title: 'تنسيق البطاقة على ورقة A4 بحجم طبيعي (1:1)',
      subtitle: 'ورقة قياسية 210 × 297 مم · المقاس الافتراضي للبطاقة 85.6 × 54.0 مم',
      frontSlot: 'وجه البطاقة',
      backSlot: 'ظهر البطاقة',
      selectPage: 'اختر صورة من الصفحات',
      noneSelected: 'غير محدد',
      captureFront: 'تصوير أو رفع الوجه',
      captureBack: 'تصوير أو رفع الظهر',
      layoutVertical: 'فوق بعض',
      layoutHorizontal: 'جنباً إلى جنب',
      layoutCustom: 'تحريك حر',
      cutGuides: 'خطوط قص إرشادية',
      calibrationTitle: 'معايرة وضبط المقاس الطبيعي',
      scalePercent: 'نسبة المعايرة (%)',
      cardWidthMm: 'العرض (مم)',
      cardHeightMm: 'الارتفاع (مم)',
      resetStandard: 'المقاس القياسي (85.6×54 مم)',
      dragTip: 'اسحب الوجه أو الظهر مباشرة على الورقة لتغيير موضعهما',
      exportCardPdf: 'تصدير ورقة البطاقة PDF',
      printCardA4: 'طباعة مباشرة (100%)',
      a4Label: 'ورقة A4 (210 × 297 مم)',
      actualSizeNote: 'تأكد عند الطباعة من اختيار "الحجم الفعلي / 100%" في إعدادات الطابعة لضمان تطابق المقاس.',
    },
    exportPdf: {
      title: 'ضغط وتصدير ملفات PDF والطباعة',
      sourceLabel: 'محتوى التصدير',
      sourcePages: 'جميع صفحات المستند',
      sourceCardA4: 'ورقة البطاقة A4 (وجه وظهر)',
      fileNameLabel: 'اسم الملف',
      compressionTitle: 'مستوى الضغط وتصغير الحجم',
      levelHighTitle: 'حجم صغير جداً (واتساب / إيميل)',
      levelHighDesc: 'تقليل كبير للحجم مع بقاء النصوص مقروءة بوضوح',
      levelMedTitle: 'ضغط متوسط (متوازن)',
      levelMedDesc: 'توازن عملي بين صغر الحجم وجودة التفاصيل للأرشفة',
      levelPrintTitle: 'جودة عالية (للطباعة)',
      levelPrintDesc: 'أقصى وضوح للنصوص والأختام والبطاقات',
      estimatedSize: 'الحجم التقديري قبل التصدير',
      baselineSize: 'الحجم الأصلي التقريبي',
      actualSizeLabel: 'الحجم الفعلي بعد الضغط',
      savingsLabel: 'نسبة التوفير',
      calculating: 'جاري الحساب...',
      downloadPdf: 'إنشاء وتحميل PDF',
      saveToArchive: 'حفظ في السجل والمزامنة',
      sharePdf: 'مشاركة الملف',
      printNow: 'طباعة مباشرة',
      noPagesWarning: 'أضف صفحة واحدة على الأقل أولاً لتتمكن من التصدير أو الطباعة.',
      exportSuccess: 'تم إنشاء وحفظ ملف PDF بنجاح',
      savedOfflineNote: 'تم حفظ الملف محلياً على جهازك',
      autoSyncedNote: 'تمت مزامنة الملف تلقائياً مع مجلد الإدريسي سكان في Google Drive',
      queuedSyncNote: 'تمت إضافته لقائمة انتظار الرفع لحين توفر الإنترنت أو الربط',
      shareUnsupported: 'تم تحميل الملف مباشرة لأن المتصفح لا يدعم نافذة المشاركة.',
      recompressSectionTitle: 'إعادة ضغط ملفات PDF المحفوظة مسبقاً',
      recompressDesc: 'اختر أي ملف PDF محفوظ من السجل لتصغير حجمه أكثر وإنتاج نسخة أخف.',
      recompressBtn: 'إعادة ضغط لحجم أصغر',
      recompressedSuccess: 'تمت إعادة ضغط الملف وتقليل حجمه بنجاح',
      noSavedPdfs: 'لا توجد ملفات PDF محفوظة في السجل بعد. قم بتصدير ملف أولاً.',
    },
    ocr: {
      title: 'استخراج النصوص وتحويلها إلى Word',
      subtitle: 'قراءة ذكية للنصوص العربية والإنجليزية مع شاشة مراجعة قبل التصدير',
      selectPageLabel: 'الصفحة المستهدفة',
      extractCurrent: 'استخراج النص من الصفحة',
      extractAll: 'استخراج جميع الصفحات',
      extracting: 'جاري قراءة النص واستخراجه...',
      editorPlaceholder: 'سيظهر النص المستخرج هنا. يمكنك تعديله أو الكتابة مباشرة قبل النسخ أو التصدير إلى Word (.docx)...',
      copyText: 'نسخ النص',
      copied: 'تم النسخ',
      exportDocx: 'تصدير وحفظ Word (.docx)',
      saveWordOffline: 'تم حفظ ملف Word في السجل المحلي ومزامنته وفق الإعدادات.',
      rtlToggle: 'اتجاه النص (يمين/يسار)',
      clearText: 'تفريغ',
      previewImage: 'معاينة الصورة الممسوحة',
      errorTitle: 'تعذّر إكمال استخراج النص تلقائياً',
      errorNoKey: 'مفتاح الخدمة غير مهيأ على الخادم، يمكنك تعديل أو كتابة النص يدوياً أدناه وتصديره كملف Word.',
      errorGeneric: 'حدث خطأ أثناء الاتصال بخدمة القراءة. يمكنك إعادة المحاولة أو التعديل يدوياً.',
      manualFallbackHint: 'يمكنك دائماً كتابة أو تعديل النص يدوياً في المحرر وتصديره كملف Word.',
      charCount: (n: number) => `${n} حرف`,
      savedWordToast: 'تم إنشاء ملف Word (.docx) وحفظه بنجاح',
    },
    sync: {
      title: 'الربط والمزامنة مع Google وسجل الملفات',
      sectionGoogleTitle: 'الربط والمزامنة مع Google',
      sectionGoogleSubtitle: 'احفظ ملفات PDF و Word تلقائياً في مجلد "الإدريسي سكان" داخل Google Drive مع دعم كامل للعمل دون اتصال',
      signInGoogle: 'تسجيل الدخول بحساب Google',
      startDemoSync: 'تفعيل وضع التجربة (Demo Sync)',
      signOut: 'تسجيل الخروج',
      connectedAs: 'متصل بالحساب',
      demoTag: 'وضع المحاكاة التجريبي',
      folderLabel: 'مجلد الحفظ في Google Drive',
      folderPathValue: 'Google Drive / الإدريسي سكان',
      networkOnline: 'متصل بالإنترنت',
      networkOffline: 'غير متصل بالإنترنت (العمل المحلي نشط)',
      simulateOfflineLabel: 'محاكاة انقطاع الإنترنت لاختبار قائمة الانتظار',
      autoSyncLabel: 'مزامنة تلقائية بمجرد توفر الإنترنت',
      autoSyncDesc: 'يُرفع كل ملف PDF أو Word جديد تلقائياً عند وجود اتصال.',
      manualSyncDesc: 'تُحفظ الملفات محلياً فقط، وترفعها يدوياً بنقرة واحدة متى شئت.',
      clientIdTitle: 'إعداد Google Client ID (اختياري)',
      clientIdPlaceholder: 'أدخل Google OAuth Client ID (مثال: 123456-abc.apps.googleusercontent.com)',
      clientIdHint: 'تسجيل الدخول بحساب Google يعمل مباشرة بنقرة واحدة عبر نافذة التصريح الرسمية. يمكنك إدخال Client ID مخصص هنا فقط إذا رغبت في ربط مشروع Google Cloud خاص بك.',
      saveConfig: 'حفظ الإعدادات',
      configSaved: 'تم حفظ إعدادات الربط',
      demoModeToggle: 'استخدام وضع المحاكاة (Demo Sync Mode) في المعاينة',
      queueTitle: 'سجل الملفات المحلية وقائمة انتظار المزامنة',
      syncAllNow: 'مزامنة قائمة الانتظار الآن',
      syncingNow: 'جاري الرفع والمزامنة...',
      emptyArchive: 'سجل الملفات فارغ حالياً. عند تصدير ملف PDF أو Word سيُحفظ هنا أولاً دون الحاجة للإنترنت.',
      statusLocal: 'محفوظ محلياً',
      statusQueued: 'في انتظار المزامنة',
      statusSyncing: 'جاري الرفع...',
      statusSynced: 'تمت المزامنة في Drive',
      statusError: 'تعذّر الرفع — أعد المحاولة',
      uploadOneTap: 'رفع إلى Drive',
      downloadBtn: 'تحميل',
      recompressBtn: 'إعادة ضغط',
      recompressTargetSmall: 'حجم صغير جداً',
      recompressTargetMedium: 'ضغط متوسط',
      deleteBtn: 'حذف',
      savedCountLabel: (n: number) => `${n} ملف محفوظ محلياً`,
      queuedCountLabel: (n: number) => `${n} في قائمة الانتظار`,
      authErrorClientId: 'أدخل Google Client ID صحيح أولاً أو استخدم وضع المحاكاة التجريبي.',
    },
    guide: {
      title: 'كيف تستخدم الإدريسي سكان؟',
      step1Title: '1. التصوير أو الرفع',
      step1Desc: 'استخدم الكاميرا الخلفية في وضع الصفحة الواحدة، التصوير المتعدد للكتب، أو وضع البطاقة للوجه والظهر.',
      step2Title: '2. ضبط المنظور وإزالة الخيال',
      step2Desc: 'اسحب الزوايا الأربع لاستواء الورقة المائلة، ثم فعّل إزالة الظلال واختر الفلتر المناسب، أو استخدم الممحاة والتمويه.',
      step3Title: '3. البطاقة بحجم 1:1 على A4',
      step3Desc: 'ضع وجه وظهر البطاقة في ورقة A4 واحدة بمقاسها الحقيقي (85.6 × 54 مم) مع خطوط قص إرشادية.',
      step4Title: '4. ضغط PDF أو تصدير Word',
      step4Desc: 'اختر مستوى الضغط وشاهد نسبة التوفير الفعلية، أو أعد ضغط أي ملف محفوظ مسبقاً، أو استخرج النصوص لملف Word.',
      step5Title: '5. الحفظ المحلي والمزامنة مع Google Drive',
      step5Desc: 'تُحفظ ملفاتك محلياً أولاً حتى دون إنترنت، وتُرفع تلقائياً أو يدوياً لمجلد "الإدريسي سكان" في Google Drive.',
      close: 'فهمت، لنبدأ',
    },
  },
  en: {
    appName: 'Al-Idrisi Scan',
    nav: {
      capture: 'Capture',
      edit: 'Clean',
      cardA4: 'Card A4',
      export: 'Export PDF',
      ocr: 'Text & Word',
      sync: 'Drive & Files',
    },
    header: {
      pagesCount: (n: number) => `${n} ${n === 1 ? 'page' : 'pages'}`,
      guideBtn: 'Quick Guide',
      langToggle: 'العربية',
      syncBtn: 'Google Sync',
    },
    capture: {
      title: 'Document & Card Scanner',
      modeSingle: 'Single Page',
      modeBatch: 'Batch Mode',
      modeIdCard: 'ID Card (Front/Back)',
      idStepFront: 'Align the FRONT of the ID card inside the frame',
      idStepBack: 'Align the BACK of the ID card inside the frame',
      shutter: 'Capture',
      switchCamera: 'Switch Camera',
      flashOn: 'Torch On',
      flashOff: 'Torch',
      uploadFiles: 'Choose from Gallery',
      sampleBtn: 'Try Sample Scans',
      samplesTitle: 'Test Instantly with Realistic Samples',
      sampleDocName: 'Skewed Bilingual Document with Shadow',
      sampleDocDesc: 'Test perspective dewarp, shadow removal, and OCR',
      sampleIdFrontName: 'Sample ID Card (Front)',
      sampleIdFrontDesc: 'Standard ID-1 size ready for 1:1 A4 layout',
      sampleIdBackName: 'Sample ID Card (Back)',
      sampleIdBackDesc: 'Pair with front on a single A4 print sheet',
      loadBothIdSamples: 'Load Front + Back & Open A4 Studio',
      cameraUnavailableTitle: 'Camera is currently unavailable',
      cameraUnavailableDesc: 'Grant camera permission, upload images from your device, or test right away with built-in sample scans.',
      retryCamera: 'Retry Camera',
      batchStripTitle: 'Captured Pages',
      goToEdit: 'Clean & Crop',
      goToCardA4: 'Arrange on A4',
      rotate: 'Rotate 90°',
      delete: 'Delete',
      moveEarlier: 'Move Up',
      moveLater: 'Move Down',
      capturedToast: 'Page added to scan batch',
    },
    edit: {
      noPageTitle: 'No page selected yet',
      noPageDesc: 'Capture a document with your camera or upload an image to start cleaning and cropping.',
      goCapture: 'Go to Capture',
      tabPerspective: 'Perspective',
      tabClean: 'Clean & Filters',
      tabRetouch: 'Retouch & Blur',
      tabWatermark: 'Watermark',
      autoDetect: 'Auto-Detect Corners',
      resetCorners: 'Reset Auto',
      applyCrop: 'Approve & Dewarp',
      dragCornersHint: 'Drag the 4 handles to match the corners of the paper or card',
      filterPureOriginal: 'Pure Original',
      filterOriginal: 'Original + De-shadow',
      filterEnhanced: 'Magic Color',
      filterGrayscale: 'Grayscale Archive',
      filterBW: 'Crisp B&W Print',
      shadowRemoval: 'Shadow Removal & Whitening',
      glareReduction: 'Glare & Flash Reduction',
      brightness: 'Brightness',
      contrast: 'Contrast',
      sharpness: 'Sharpness',
      resetAdjustments: 'Reset to Auto',
      toolErase: 'Spot Eraser',
      toolBlur: 'Privacy Blur',
      brushSize: 'Brush Size',
      undoStroke: 'Undo',
      clearStrokes: 'Clear All',
      retouchHint: 'Paint over dust/spots to erase them, or brush over sensitive numbers to blur',
      watermarkEnable: 'Enable Watermark',
      watermarkText: 'Watermark Text',
      watermarkOpacity: 'Opacity',
      watermarkPreset1: 'FOR SUBMISSION ONLY',
      watermarkPreset2: 'CERTIFIED COPY',
      watermarkPreset3: 'CONFIDENTIAL',
      pageActions: 'Assign page to ID Card:',
      assignFront: 'Card Front',
      assignBack: 'Card Back',
      processing: 'Processing...',
    },
    cardA4: {
      title: '1:1 ID Card A4 Print Layout',
      subtitle: 'Standard A4 (210 × 297 mm) · Standard ID-1 Card (85.6 × 54.0 mm)',
      frontSlot: 'Card Front',
      backSlot: 'Card Back',
      selectPage: 'Choose from pages',
      noneSelected: 'Not set',
      captureFront: 'Capture or Upload Front',
      captureBack: 'Capture or Upload Back',
      layoutVertical: 'Stacked',
      layoutHorizontal: 'Side by Side',
      layoutCustom: 'Free Drag',
      cutGuides: 'Show Cut Guides',
      calibrationTitle: '1:1 Scale & Size Calibration',
      scalePercent: 'Scale Calibration (%)',
      cardWidthMm: 'Width (mm)',
      cardHeightMm: 'Height (mm)',
      resetStandard: 'Standard Size (85.6×54 mm)',
      dragTip: 'Drag Front or Back card directly on the A4 sheet to reposition',
      exportCardPdf: 'Export Card A4 PDF',
      printCardA4: 'Print Direct (100%)',
      a4Label: 'A4 Sheet (210 × 297 mm)',
      actualSizeNote: 'When printing, choose "Actual Size / 100%" in your printer dialog for exact 1:1 physical dimensions.',
    },
    exportPdf: {
      title: 'PDF Compression, Recompression & Print',
      sourceLabel: 'Export Source',
      sourcePages: 'All Document Pages',
      sourceCardA4: '1:1 ID Card A4 Sheet',
      fileNameLabel: 'File Name',
      compressionTitle: 'Compression & Size Reduction',
      levelHighTitle: 'Ultra-Compact (WhatsApp / Email)',
      levelHighDesc: 'Maximum size reduction while keeping text clearly legible',
      levelMedTitle: 'Medium (Balanced)',
      levelMedDesc: 'Practical balance of small size and crisp archival detail',
      levelPrintTitle: 'High Quality (Print)',
      levelPrintDesc: 'Maximum clarity for seals, signatures, and ID cards',
      estimatedSize: 'Estimated Size Before Export',
      baselineSize: 'Approx. Uncompressed Size',
      actualSizeLabel: 'Actual Compressed Size',
      savingsLabel: 'Size Saved',
      calculating: 'Calculating...',
      downloadPdf: 'Create & Download PDF',
      saveToArchive: 'Save to Archive & Sync',
      sharePdf: 'Share File',
      printNow: 'Print Direct',
      noPagesWarning: 'Add at least one scanned page first to export or print.',
      exportSuccess: 'PDF created and saved successfully',
      savedOfflineNote: 'Saved locally on your device for offline access',
      autoSyncedNote: 'Automatically synced to "الإدريسي سكان" folder in Google Drive',
      queuedSyncNote: 'Added to Sync Queue until online or connected',
      shareUnsupported: 'Downloaded directly because your browser does not support native file sharing.',
      recompressSectionTitle: 'Recompress Previously Saved PDFs',
      recompressDesc: 'Select any saved PDF in your local archive to shrink its size even further.',
      recompressBtn: 'Recompress Smaller',
      recompressedSuccess: 'PDF recompressed with additional size savings',
      noSavedPdfs: 'No saved PDFs in archive yet. Export a PDF first.',
    },
    ocr: {
      title: 'Text Extraction & Word (.docx) Export',
      subtitle: 'Bilingual Arabic & English OCR with quick review and editing before saving',
      selectPageLabel: 'Target Page',
      extractCurrent: 'Extract Page Text',
      extractAll: 'Extract All Pages',
      extracting: 'Reading and extracting text...',
      editorPlaceholder: 'Extracted text will appear here. Review or edit freely before copying or exporting to Word (.docx)...',
      copyText: 'Copy Text',
      copied: 'Copied',
      exportDocx: 'Export & Save Word (.docx)',
      saveWordOffline: 'Word document saved offline and queued/synced per your settings.',
      rtlToggle: 'Direction (RTL / LTR)',
      clearText: 'Clear',
      previewImage: 'Scanned Page Preview',
      errorTitle: 'Automatic extraction could not complete',
      errorNoKey: 'Server API key is not configured. You can still type or edit text manually below and export to Word.',
      errorGeneric: 'Could not reach the OCR service. Please retry or edit text manually.',
      manualFallbackHint: 'You can always type or fix text manually in the editor and export a Word file.',
      charCount: (n: number) => `${n} chars`,
      savedWordToast: 'Word (.docx) file exported and saved to archive',
    },
    sync: {
      title: 'Google Drive Sync & Offline Archive',
      sectionGoogleTitle: 'Connect & Sync with Google',
      sectionGoogleSubtitle: 'Automatically back up PDF and Word files into a dedicated "الإدريسي سكان" Google Drive folder with full offline support',
      signInGoogle: 'Sign in with Google',
      startDemoSync: 'Connect Demo Sync Mode',
      signOut: 'Sign Out',
      connectedAs: 'Connected Account',
      demoTag: 'Demo Sync Mode',
      folderLabel: 'Target Google Drive Folder',
      folderPathValue: 'Google Drive / الإدريسي سكان',
      networkOnline: 'Online',
      networkOffline: 'Offline (Saving locally first)',
      simulateOfflineLabel: 'Simulate Offline Mode (Test Sync Queue)',
      autoSyncLabel: 'Auto-Sync when internet is available',
      autoSyncDesc: 'Every new PDF or Word export uploads automatically when online.',
      manualSyncDesc: 'Files stay local until you tap Upload to Drive manually.',
      clientIdTitle: 'Google Client ID Configuration',
      clientIdPlaceholder: 'Enter Google OAuth Client ID (e.g. 123456-abc.apps.googleusercontent.com)',
      clientIdHint: 'Enter your Google Cloud OAuth Client ID for live Drive uploads, or keep Demo Sync Mode active for instant testing inside preview.',
      saveConfig: 'Save Configuration',
      configSaved: 'Sync settings saved',
      demoModeToggle: 'Use Demo Sync Mode in Preview',
      queueTitle: 'Offline File Archive & Sync Queue',
      syncAllNow: 'Sync Queue Now',
      syncingNow: 'Uploading & syncing...',
      emptyArchive: 'Your local file archive is empty. Exported PDF and Word files are saved here offline-first.',
      statusLocal: 'Saved Locally',
      statusQueued: 'Queued for Sync',
      statusSyncing: 'Uploading...',
      statusSynced: 'Synced to Drive',
      statusError: 'Upload failed — Retry',
      uploadOneTap: 'Upload to Drive',
      downloadBtn: 'Download',
      recompressBtn: 'Recompress',
      recompressTargetSmall: 'Ultra-Compact',
      recompressTargetMedium: 'Balanced',
      deleteBtn: 'Delete',
      savedCountLabel: (n: number) => `${n} saved locally`,
      queuedCountLabel: (n: number) => `${n} in sync queue`,
      authErrorClientId: 'Please enter a valid Google Client ID first or enable Demo Sync Mode.',
    },
    guide: {
      title: 'How to use Al-Idrisi Scan',
      step1Title: '1. Capture or Upload',
      step1Desc: 'Use the rear camera in Single, Batch, or ID Card (Front & Back) mode, or pick images from your device.',
      step2Title: '2. Dewarp & Clean Shadows',
      step2Desc: 'Drag the 4 corner handles to flatten angled paper, remove shadows and glare, apply B&W or Enhanced Color, or erase spots.',
      step3Title: '3. 1:1 ID Card on A4',
      step3Desc: 'Arrange Front & Back of any ID card at exact physical size (85.6 × 54 mm) on an A4 sheet with optional cut guides.',
      step4Title: '4. Compress PDF or Export Word',
      step4Desc: 'Choose compression tiers, inspect actual size & savings %, recompress saved PDFs anytime, or extract text to .docx.',
      step5Title: '5. Offline Archive & Google Drive Sync',
      step5Desc: 'All exported files are saved locally first and automatically or manually synced to your "الإدريسي سكان" Google Drive folder.',
      close: 'Got it, let’s scan',
    },
  },
};
