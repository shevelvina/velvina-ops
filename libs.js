// Outside code, each file pinned to its fingerprint: if a single letter changes at the source, the browser refuses to run it.
const LIB = {
  supabase: ['https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/supabase.js', 'sha384-0w2KAL2YHP6wKOkUDzkCDGgVvfmHnj02DHeQ6XcHOgTfFsGyonKOpShMH1x6nk9o'],
  ExcelJS: ['https://cdn.jsdelivr.net/npm/exceljs@4.4.0/dist/exceljs.min.js', 'sha384-Pqp51FUN2/qzfxZxBCtF0stpc9ONI6MYZpVqmo8m20SoaQCzf+arZvACkLkirlPz'],
  XLSX: ['https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js', 'sha384-EnyY0/GSHQGSxSgMwaIPzSESbqoOLSexfnSMN2AP+39Ckmn92stwABZynq1JyzdT'],
};
export const lib = name => window[name] ? Promise.resolve(window[name]) : new Promise((ok, no) => {
  const s = document.createElement('script'); [s.src, s.integrity] = LIB[name]; s.crossOrigin = 'anonymous';
  s.onload = () => ok(window[name]); s.onerror = () => { s.remove(); no(new Error('ملف ما اتحمّلش. جرّب تاني')); };
  document.head.append(s);
});
