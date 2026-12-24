const seguridad = [
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "no-referrer" },
];
export default {
  reactStrictMode: true,
  poweredByHeader: false,
  serverExternalPackages: ["pg", "@electric-sql/pglite"],
  // El servidor crea sus propias tablas al partir: necesita estos archivos.
  outputFileTracingIncludes: { "/**": ["./migraciones/**"] },
  headers: async () => [{ source: "/:ruta*", headers: seguridad }],
};
