# Registro de decisiones
## Confirmadas por el usuario
- D01: empresa inicial Transportes Zamora SRL; MVP de empresa única, posible expansión posterior; nombre genérico mvp-gestion-transporte (sin espacios).
- D02: desde cero, monorepo backend/web/móvil; React Vite Tailwind shadcn; Android inicial.
- D03: roles administrador, supervisor, conductor y consulta; conductor limitado a vehículos asignados.
- D04: ingresos por servicio y jornada; registro directo sin aprobación; método de pago sin saldos de cuentas; cuotas de crédito como egresos; BOB únicamente.
- D05: comprobantes opcionales, archivos en servidor backend; importación histórica Excel.
- D06: offline con sincronización posterior; máximo 7 días de acceso offline; admin y supervisor modifican movimientos sincronizados con auditoría.
- D07: desarrollo local, PostgreSQL Neon en producción.
## Decisiones técnicas propuestas (adoptadas como defaults revisables)
- D08: tabla companies y company_id desde inicio; una empresa provisionada por seed/setup; sin selector ni CRUD multiempresa en v1. Roles por membresía, datos aislados; futura activación requiere revisión de seguridad.
- D09: Express TS, Prisma, Flutter BLoC/Drift/Dio/go_router, Docker Compose, OpenAPI, GitHub Actions. Versiones se fijan en TASK-001 según compatibilidad real.
- D10: access 15 min, refresh rotativo 30 días, web y móvil simultáneos; web cookie HttpOnly Secure SameSite y protección CSRF, móvil almacenamiento seguro; biometría local opcional. Offline desde última validación real, máximo 7 días; no extender por desbloqueo.
- D11: UUID, idempotencia por empresa/actor/operación, control optimista de versión, cola durable; cambios a registros sincronizados solo online. Rechazos no se descartan.
- D12: importación .xlsx con plantilla, vista previa, validación completa y confirmación atómica; deduplicación por identificador de origen y lote, advertencias de similitud.
- D13: comprobantes privados, límite inicial 10 MB/archivo, JPEG/PNG/WebP/PDF; almacenamiento persistente fuera de webroot; backups de DB y archivos. Hosting API/web pendiente.
- D14: para ingresos de transporte, no combinar registro consolidado de jornada y servicios del mismo vehículo/fecha sin corrección previa; MVP no modela servicios individuales incluidos en un consolidado.
- D15: alcance por defecto conductor: movimientos propios en vehículos asignados; consulta: lectura de toda empresa sin edición; supervisor no gestiona usuarios/catálogos. Permisos configurables por administrador.
- D16: cantidades y precios unitarios hasta 4 decimales; importe a 2, redondeo half-up; reconciliar diferencia con recibo mediante corrección explícita, no silenciosa.
- D17: importación solo admin, exportación admin/supervisor/consulta, anulaciones admin/supervisor; plazo de retención y alojamiento se definirán antes de producción.
