package com.example.domain.catalog

import com.example.domain.model.TramiteCategory

object SpainCatalog {

    val PERSONS = listOf("Fahad", "Tayyab", "Adnan", "Waqar")
    const val SUB_PROFILES_PER_PERSON = 8
    const val TOTAL_PROFILES = 32

    const val DEFAULT_PAIS = "ANGOLA"
    const val DEFAULT_TEL = "+34672395482"
    const val DEFAULT_EMAIL = "elsa22448@gmail.com"
    const val DEFAULT_PKT_SECONDS = "1,3,5,6,12,15,18,22,28,41,47,51,57"
    const val DEFAULT_PROXY_SEED_VER = "v2.29.5.51-a"
    const val DEFAULT_CAPTCH_KEY = "38a90e803b1bb00340af0138264dd8aa"

    val DEFAULT_PHONE_LIST = listOf(
        "+34672395482", "0034672395482", "672395482",
        "+34671886226", "0034671886226", "671886226",
        "+34671886221", "0034671886221", "671886221",
        "+34678879528", "0034678879528", "678879528",
        "+34600591562", "0034600591562", "600591562",
        "+34678442433", "0034678442433", "678442433"
    )

    val DEFAULT_EMAIL_LIST = listOf(
        "jasminlara786@gmail.com",
        "cd6458253@gmail.com",
        "bryanluis245@gmail.com",
        "daniel7869012@gmail.com",
        "jaatony689@gmail.com",
        "elsa22448@gmail.com",
        "natalia6351510@gmail.com"
    )

    val DEFAULT_OXYLABS_PROXIES: List<String> = (8001..8030).map { port ->
        "ddc.oxylabs.io:$port:ddc_c16d85a0:Hv+5DeP=vTdF"
    }

    val PROVINCIAS = listOf(
        "A Coruña", "Albacete", "Alicante", "Almería", "Araba", "Asturias", "Ávila",
        "Badajoz", "Barcelona", "Bizkaia", "Burgos", "Cáceres", "Cádiz", "Cantabria",
        "Castellón", "Ceuta", "Ciudad Real", "Córdoba", "Cuenca", "Gipuzkoa", "Girona",
        "Granada", "Guadalajara", "Huelva", "Huesca", "Illes Balears", "Jaén",
        "La Rioja", "Las Palmas", "León", "Lleida", "Lugo", "Madrid", "Málaga",
        "Melilla", "Murcia", "Navarra", "Ourense", "Palencia", "Pontevedra",
        "Salamanca", "S.C. Tenerife", "Segovia", "Sevilla", "Soria", "Tarragona",
        "Teruel", "Toledo", "Valencia", "Valladolid", "Zamora", "Zaragoza"
    )

    private object PT {
        const val HUELLAS = "POLICÍA-TOMA DE HUELLAS (EXPEDICIÓN DE TARJETA) INICIAL, RENOVACIÓN, DUPLICADO Y LEY 14/2013"
        const val TIE = "POLICIA - RECOGIDA DE TARJETA DE IDENTIDAD DE EXTRANJERO (TIE)"
        const val TIE_DGM = "POLICÍA-RECOGIDA DE LA TIE CUYA AUTORIZACIÓN RESUELVE LA DIRECCIÓN GENERAL DE GESTIÓN MIGRATORIA"
        const val NIE = "POLICIA-ASIGNACIÓN DE NIE"
        const val ASIGNACION_NIE = "Asignación de N.I.E."
        const val CERT_RESIDENTE = "Certificado de residente o no residente"
        const val CERTS_UE_PLAIN = "CERTIFICADOS UE"
        const val CARTA = "POLICIA-CARTA DE INVITACIÓN"
        const val CERT_UE = "POLICIA-CERTIFICADO DE REGISTRO DE CIUDADANO DE LA U.E."
        const val CERTS = "POLICIA-CERTIFICADOS (DE RESIDENCIA, DE NO RESIDENCIA Y DE CONCORDANCIA)"
        const val CERTS_UE = "POLICIA-CERTIFICADOS UE"
        const val CERTS_NIE = "POLICIA-CERTIFICADOS Y ASIGNACION NIE"
        const val CERTS_NIE_NC = "POLICIA-CERTIFICADOS Y ASIGNACION NIE (NO COMUNITARIOS)"
        const val CEDULA = "POLICÍA - CÉDULA DE INSCRIPCIÓN"
        const val PRORROGA = "POLICÍA-PRORROGA DE ESTANCIA"
        const val TARJ_ROJA = "POLICÍA-RECOGIDA DE TARJETA ROJA (PROTECCIÓN INTERNACIONAL)"
        const val SOL_TARJ_ROJA = "POLICÍA-SOLICITUD TARJETA ROJA"
        const val DOC_ROJA = "Policía-Documento acreditativo solicitante,en tramitación,de protección internacional (tarjeta roja)"
        const val BREXIT = "POLICÍA-EXP.TARJETA ASOCIADA AL ACUERDO DE RETIRADA CIUDADANOS BRITÁNICOS Y SUS FAMILIARES (BREXIT)"
        const val TARJ_DGM = "POLICÍA-EXPEDICIÓN DE TARJETAS CUYA AUTORIZACIÓN RESUELVE LA DIRECCIÓN GENERAL DE GESTIÓN MIGRATORIA"
        const val APATRIDIA = "POLICÍA-EXPEDICIÓN/RENOVACIÓN DE DOCUMENTOS DE SOLICITUD DE APATRIDIA"
        const val EXP_CARTA_INV = "Expedición de Carta de Invitación"
        const val EX_RENOV_O_MOD = "RENOVACIONES, PRÓRROGAS O MODIFICACIONES"
        const val UCRANIA = "POLICÍA TARJETA CONFLICTO UCRANIA–ПОЛІЦІЯ -КАРТКА ДЛЯ ПЕРЕМІЩЕНИХ ОСІБ ВНАСЛІДОК КОНФЛІКТУ В УКРАЇНІ"
        const val UCRANIA_SOL = "POLICÍA - UCRANIA : SOLICITUD PROTECCIÓN TEMPORAL DESPLAZADOS"
        const val AUTOREG = "POLICIA-AUTORIZACIÓN DE REGRESO"
        const val RECOG_CERT_AUTOREG = "POLICÍA-RECOGIDA CERTIFICADO Y AUTORIZACIÓN DE REGRESO"
        const val INFO = "POLICIA-INFORMACION DE TRÁMITES DE LA COMISARÍA DE POLICIA"
        const val ASILO_SOL = "POLICIA- SOLICITUD ASILO"
        const val ASILO_EXP = "POLICIA- EXPEDICIÓN/RENOVACIÓN DE DOCUMENTOS DE SOLICITANTES DE ASILO"
        const val ASILO_INFO = "POLICIA-ASILO INFORMACION"
        const val ASILO_MADRID = "ASILO - PRIMERA CITA-provincia de Madrid"
        const val OTROS = "POLICIA - OTROS TRÁMITES COMISARIA"
        const val CAMBIO_DOM = "POLICIA - COMUNICACIÓN DE CAMBIO DE DOMICILIO"
        const val TITULOS = "POLICÍA - TÍTULOS DE VIAJE"
        const val SOL_APATRIDA = "POLICÍA - SOLICITUD DE APATRIDA"
        const val CERT_CONC = "POLICIA - CERTIFICADOS CONCORDANCIA"
        const val NIE_NO_RES = "POLICÍA-ASIGNACIÓN NIE NO RESIDENTE NO COMUNITARIO"
        const val CERTS_RES_CONC = "POLICÍA-CERTIFICADOS (RESIDENCIA Y CONCORDANCIA)"
        const val POL_ASILO_SOL = "POLICÍA-SOLICITUD ASILO"
        const val CERT_NIE = "POLICIA-CERTIFICADOS Y ASIGNACION NIE"
        const val CERT_NIE_NO_COM = "POLICIA-CERTIFICADOS Y ASIGNACION NIE (NO COMUNITARIOS)"
        const val CONSULTA_NIE = "POLICÍA-CONSULTA N.º DE NIE ASIGNADO"
        const val DECL_ENTRADA = "POLICÍA-DECLARACIÓN DE ENTRADA"
        const val PRORROGA_CON = "POLICÍA - PRORROGA DE ESTANCIA CON VISADO"
        const val PRORROGA_SIN = "POLICÍA - PRORROGA DE ESTANCIA SIN VISADO"
        const val EX_ASIG_NIE_COM = "ASIGNACION NIE CIUDADANOS COMUNITARIOS"

        // Extranjeria
        const val EX_ARRAIGO = "AUT. DE RESIDENCIA TEMPORAL POR CIRCUNS. EXCEPCIONALES POR ARRAIGO"
        const val EX_ARRAIGO2 = "AUTORIZACIONES DE RESIDENCIA TEMPORAL POR MOTIVOS DE ARRAIGO Y OTRAS CIRCUNSTANCIAS EXCEPCIONALES"
        const val EX_TRABAJO_EST = "AUTORIZACIONES DE TRABAJO POR ESTUDIOS"
        const val EX_FAM_UE = "AUTORIZACIONES DE RESIDENCIA TEMPORAL Y PERMANENTE DE FAMILIAR DE CIUDADANO DE LA UNION EUROPEA"
        const val EX_TRABAJO = "AUTORIZACIONES DE TRABAJO, RENOVACIONES, PRÓRROGAS Y MODIFICACIONES"
        const val EX_AUTOREG = "AUTORIZACIÓN DE REGRESO"
        const val EX_MEN_ESP = "AUTORIZACIÓN DE RESIDENCIA DE MENORES O INCAPACITADOS NACIDOS EN ESPAÑA"
        const val EX_MEN_NOESP = "AUTORIZACIÓN DE RESIDENCIA DE MENORES O INCAPACITADOS NO NACIDOS EN ESPAÑA"
        const val EX_FAM_REAG = "AUTORIZACIÓN DE RESIDENCIA TEMPORAL POR REAGRUPACIÓN FAMILIAR"
        const val EX_ESTUDIO = "ESTANCIA POR ESTUDIOS"
        const val EX_FAM_COM = "FAMILIARES DE RESIDENTES COMUNITARIOS"
        const val EX_INFO = "INFORMACIÓN"
        const val EX_MOD = "MODIFICACIÓN de las SITUACIONES (sujeto legitimado EXTRANJERO)"
        const val EX_REAG = "REAGRUPACIÓN FAMILIAR"
        const val EX_REG = "REGISTRO"
        const val EX_RENOV = "RENOVACIONES DE AUT. DE RESIDENCIA y/o AUT. DE RESIDENCIA Y TRABAJO"
        const val EX_RENOV2 = "RENOVACIONES DE RESIDENCIA"
        const val EX_RENOV_REAG = "RENOVACIÓN AUTORIZACIÓN RESIDENCIA POR REAGRUPACIÓN FAMILIAR"
        const val EX_LARGA = "Recuperación de la autorización de larga duración"
        const val EX_RENOVPP = "Renovaciones, Prórrogas y Modificaciones"
        const val EX_FAM_ESP = "RESIDENCIA TEMPORAL DE FAMILIARES DE PERSONAS CON NACIONALIDAD ESPAÑOLA"
        const val EX_LARGA_ACC = "ACCESO A 1ª AUT. DE RESIDENCIA DE LARGA DURACIÓN Y LARGA DURACIÓN UE"
        const val EX_SOL_INIC = "SOLICITUD DE AUTORIZACIONES INICIALES"
        const val EX_SOL = "SOLICITUD DE AUTORIZACIONES"
        const val EX_IBIZA_INFO = "INFORMACIÓN GENERAL - IBIZA"
        const val EX_IBIZA_RENOV = "RENOVACIONES, PRÓRROGAS Y MODIFICACIONES"
        const val EX_IBIZA_SOL = "SOLICITUD AUTORIZACIONES - IBIZA"
        const val EX_MALL_SOL = "SOLICITUD AUTORIZACIONES - MALLORCA"

        // Regularizacion
        const val REG = "AUTORIZACIONES EXTRAORDINARIAS: RESIDENCIA CIR. EXC. POR RAZÓN DE ARRAIGO Y ARRAIGO EXTRAORDINARIO"
    }

    data class ProvinceTramites(
        val policia: List<String>,
        val extranjeria: List<String>,
        val regularizacion: List<String>
    ) {
        fun forCategory(cat: TramiteCategory): List<String> = when (cat) {
            TramiteCategory.POLICIA -> policia
            TramiteCategory.EXTRANJERIA -> extranjeria
            TramiteCategory.REGULARIZACION -> regularizacion
        }
    }

    private val POL_COMUN = listOf(
        PT.HUELLAS, PT.TIE, PT.NIE, PT.CARTA, PT.CERT_UE, PT.CERTS, PT.CEDULA,
        PT.UCRANIA, PT.DOC_ROJA, PT.BREXIT, PT.TARJ_DGM, PT.PRORROGA, PT.TIE_DGM,
        PT.APATRIDIA, PT.AUTOREG, PT.INFO
    )

    private val EX_COMUN = listOf(
        PT.EX_ARRAIGO, PT.EX_FAM_UE, PT.EX_TRABAJO, PT.EX_AUTOREG,
        PT.EX_FAM_REAG, PT.EX_INFO, PT.EX_MOD, PT.EX_REAG,
        PT.EX_RENOV, PT.EX_RENOV_REAG, PT.EX_FAM_ESP, PT.EX_SOL_INIC
    )

    private val DEFAULT_TRAMITES = ProvinceTramites(
        policia = POL_COMUN,
        extranjeria = EX_COMUN,
        regularizacion = listOf(PT.REG)
    )

    private val PROVINCIA_TRAMITE_MAP: Map<String, ProvinceTramites> = mapOf(
        "A Coruña" to ProvinceTramites(
            policia = listOf(
                PT.TIE, PT.ASILO_EXP, PT.ASILO_SOL, PT.NIE, PT.ASILO_INFO, PT.AUTOREG,
                PT.CARTA, PT.CERT_UE, PT.CERTS, PT.CERTS_UE, PT.CERTS_NIE, PT.INFO,
                PT.CEDULA, PT.UCRANIA_SOL, PT.UCRANIA, PT.HUELLAS
            ),
            extranjeria = listOf(
                PT.EX_LARGA_ACC, PT.EX_ARRAIGO, PT.EX_TRABAJO_EST, PT.EX_ESTUDIO,
                PT.EX_FAM_COM, PT.EX_INFO, PT.EX_REAG, PT.EX_RENOV, PT.EX_RENOV_REAG, PT.EX_FAM_ESP
            ),
            regularizacion = listOf(PT.REG)
        ),
        "Alicante" to ProvinceTramites(
            policia = listOf(
                PT.ASIGNACION_NIE, PT.CERT_RESIDENTE, PT.CERTS_UE_PLAIN, PT.CERT_CONC,
                PT.TIE, PT.ASILO_EXP, PT.ASILO_SOL, PT.CARTA, PT.CERT_UE,
                PT.UCRANIA_SOL, PT.UCRANIA, PT.HUELLAS
            ),
            extranjeria = listOf(
                PT.EX_FAM_UE, PT.EX_ARRAIGO2, PT.EX_TRABAJO, PT.EX_AUTOREG,
                PT.EX_MEN_ESP, PT.EX_MEN_NOESP, PT.EX_FAM_REAG, PT.EX_ESTUDIO,
                PT.EX_INFO, PT.EX_MOD, PT.EX_LARGA, PT.EX_REG, PT.EX_RENOV2,
                PT.EX_RENOVPP, PT.EX_FAM_ESP
            ),
            regularizacion = listOf(PT.REG)
        ),
        "Madrid" to ProvinceTramites(
            policia = POL_COMUN + listOf(PT.ASILO_MADRID, PT.TARJ_ROJA, PT.ASILO_SOL, PT.ASILO_EXP, PT.ASILO_INFO),
            extranjeria = EX_COMUN + listOf(PT.EX_ARRAIGO2, PT.EX_LARGA, PT.EX_LARGA_ACC),
            regularizacion = listOf(PT.REG)
        ),
        "Barcelona" to ProvinceTramites(
            policia = listOf(
                PT.EX_AUTOREG, PT.CERT_CONC, PT.TIE, PT.TITULOS, PT.ASILO_EXP,
                PT.NIE, PT.CARTA, PT.CERT_UE, PT.CERTS, PT.CERTS_NIE, PT.CERTS_NIE_NC,
                PT.UCRANIA, PT.NIE_NO_RES, PT.CERTS_RES_CONC, PT.BREXIT, PT.TARJ_DGM, PT.HUELLAS
            ),
            extranjeria = emptyList(),
            regularizacion = listOf(PT.REG)
        ),
        "Illes Balears" to ProvinceTramites(
            policia = listOf(PT.HUELLAS, PT.TIE, PT.NIE, PT.CERTS, PT.CEDULA, PT.UCRANIA, PT.TARJ_DGM, PT.TIE_DGM, PT.APATRIDIA),
            extranjeria = listOf(PT.EX_IBIZA_INFO, PT.EX_IBIZA_RENOV, PT.EX_IBIZA_SOL, PT.EX_MALL_SOL),
            regularizacion = emptyList()
        ),
        "Valencia" to ProvinceTramites(
            policia = POL_COMUN + listOf(PT.TARJ_ROJA),
            extranjeria = EX_COMUN + listOf(PT.EX_LARGA, PT.EX_LARGA_ACC),
            regularizacion = listOf(PT.REG)
        ),
        "Sevilla" to ProvinceTramites(
            policia = POL_COMUN,
            extranjeria = EX_COMUN + listOf(PT.EX_LARGA_ACC),
            regularizacion = listOf(PT.REG)
        ),
        "Málaga" to ProvinceTramites(
            policia = POL_COMUN + listOf(PT.TARJ_ROJA),
            extranjeria = EX_COMUN + listOf(PT.EX_LARGA_ACC),
            regularizacion = listOf(PT.REG)
        ),
        "Murcia" to ProvinceTramites(
            policia = listOf(
                PT.TIE, PT.ASILO_EXP, PT.ASILO_SOL,
                "POLICIA-Asignación de NIE - Murcia",
                "POLICIA-Autorización de Regreso - Murcia",
                PT.CERT_UE, PT.CERTS,
                "POLICIA-Expedición de Carta de Invitación - Murcia",
                PT.CEDULA, PT.SOL_APATRIDA, PT.UCRANIA_SOL, PT.UCRANIA, PT.HUELLAS
            ),
            extranjeria = listOf(PT.EX_SOL),
            regularizacion = listOf(PT.REG)
        ),
        "Albacete" to ProvinceTramites(
            policia = listOf(
                PT.CERT_CONC, PT.TIE, PT.TITULOS, PT.ASILO_EXP, PT.CARTA, PT.CERTS_NIE_NC,
                PT.INFO, PT.CEDULA, PT.SOL_APATRIDA, PT.UCRANIA_SOL, PT.UCRANIA,
                PT.APATRIDIA, PT.TARJ_ROJA, PT.POL_ASILO_SOL, PT.HUELLAS
            ),
            extranjeria = emptyList(),
            regularizacion = listOf(PT.REG)
        ),
        "Almería" to ProvinceTramites(
            policia = listOf(PT.TIE, PT.ASILO_EXP, PT.ASILO_SOL, PT.NIE, PT.CARTA, PT.CERT_UE, PT.CERTS, PT.UCRANIA, PT.HUELLAS),
            extranjeria = listOf(PT.EX_ARRAIGO, PT.EX_FAM_COM),
            regularizacion = listOf(PT.REG)
        ),
        "León" to ProvinceTramites(
            policia = listOf(PT.HUELLAS, PT.TIE, PT.NIE, PT.CARTA, PT.CERT_UE, PT.CERTS, PT.CEDULA, PT.UCRANIA, PT.TARJ_DGM, PT.TIE_DGM, PT.PRORROGA, PT.AUTOREG),
            extranjeria = listOf(PT.EX_ARRAIGO, PT.EX_FAM_REAG, PT.EX_RENOV, PT.EX_SOL_INIC),
            regularizacion = listOf(PT.REG)
        ),
        "Bizkaia" to ProvinceTramites(
            policia = listOf(
                PT.EXP_CARTA_INV, PT.TIE, PT.TITULOS, PT.ASILO_EXP, PT.ASILO_SOL, PT.NIE,
                PT.AUTOREG, PT.CERT_UE, PT.CERTS, PT.UCRANIA_SOL, PT.UCRANIA, PT.APATRIDIA, PT.HUELLAS
            ),
            extranjeria = listOf(PT.EX_RENOV_O_MOD, PT.EX_SOL_INIC),
            regularizacion = listOf(PT.REG)
        ),
        "Badajoz" to ProvinceTramites(
            policia = listOf(
                PT.TIE, PT.TITULOS, PT.ASILO_EXP, PT.ASILO_SOL, PT.ASILO_INFO, PT.CARTA,
                PT.CERT_UE, PT.CERTS_NIE, PT.INFO, PT.CEDULA, PT.UCRANIA, PT.PRORROGA,
                PT.RECOG_CERT_AUTOREG, PT.TARJ_ROJA, PT.HUELLAS
            ),
            extranjeria = listOf(PT.EX_INFO, PT.EX_SOL),
            regularizacion = listOf(PT.REG)
        ),
        "Ávila" to ProvinceTramites(
            policia = listOf(
                PT.CAMBIO_DOM, PT.TIE, PT.TITULOS, PT.ASILO_EXP, PT.ASILO_SOL, PT.CARTA,
                PT.CERT_UE, PT.CERTS_NIE, PT.INFO, PT.CEDULA, PT.SOL_APATRIDA,
                PT.UCRANIA_SOL, PT.UCRANIA, PT.HUELLAS
            ),
            extranjeria = listOf(PT.EX_SOL),
            regularizacion = listOf(PT.REG)
        ),
        "Asturias" to ProvinceTramites(
            policia = listOf(
                PT.CAMBIO_DOM, PT.TIE, PT.TITULOS, PT.ASILO_EXP, PT.ASILO_SOL, PT.AUTOREG,
                PT.CARTA, PT.CERT_UE, PT.CERTS, PT.CERTS_NIE, PT.INFO, PT.CEDULA,
                PT.UCRANIA, PT.PRORROGA, PT.HUELLAS
            ),
            extranjeria = listOf(PT.EX_ARRAIGO, PT.EX_FAM_COM, PT.EX_INFO, PT.EX_SOL),
            regularizacion = listOf(PT.REG)
        ),
        "Araba" to ProvinceTramites(
            policia = listOf(PT.OTROS, PT.TIE, PT.ASILO_SOL, PT.CARTA, PT.SOL_APATRIDA, PT.UCRANIA_SOL, PT.UCRANIA, PT.HUELLAS),
            extranjeria = listOf(PT.EX_INFO, PT.EX_SOL_INIC),
            regularizacion = listOf(PT.REG)
        ),
        "Burgos" to ProvinceTramites(
            policia = listOf(PT.TIE, PT.ASILO_EXP, PT.ASILO_SOL, PT.NIE, PT.AUTOREG, PT.CARTA, PT.CERT_UE, PT.CERTS, PT.INFO, PT.UCRANIA, PT.HUELLAS),
            extranjeria = listOf(PT.EX_SOL),
            regularizacion = listOf(PT.REG)
        ),
        "Cáceres" to ProvinceTramites(
            policia = listOf(PT.TIE, PT.ASILO_SOL, PT.NIE, PT.CARTA, PT.CERT_UE, PT.CERTS, PT.CEDULA, PT.UCRANIA_SOL, PT.UCRANIA, PT.PRORROGA, PT.SOL_TARJ_ROJA, PT.HUELLAS),
            extranjeria = listOf(PT.EX_SOL),
            regularizacion = listOf(PT.REG)
        ),
        "Cádiz" to ProvinceTramites(
            policia = listOf(
                PT.CERT_CONC, PT.CAMBIO_DOM, PT.OTROS, PT.TIE, PT.TITULOS, PT.ASILO_EXP,
                PT.ASILO_SOL, PT.NIE, PT.AUTOREG, PT.CARTA, PT.CERT_UE, PT.CERTS,
                PT.CERT_NIE, PT.CERT_NIE_NO_COM, PT.INFO, PT.CEDULA, PT.PRORROGA_CON,
                PT.PRORROGA_SIN, PT.UCRANIA, PT.NIE_NO_RES, PT.CERTS_RES_CONC, PT.CONSULTA_NIE,
                PT.DECL_ENTRADA, PT.BREXIT, PT.APATRIDIA, PT.PRORROGA, PT.RECOG_CERT_AUTOREG, PT.HUELLAS
            ),
            extranjeria = listOf(PT.EX_ASIG_NIE_COM, PT.EX_INFO, PT.EX_REAG, PT.EX_SOL),
            regularizacion = listOf(PT.REG)
        )
    )

    fun getTramitesForProvincia(provincia: String): ProvinceTramites {
        return PROVINCIA_TRAMITE_MAP[provincia] ?: DEFAULT_TRAMITES
    }

    val COUNTRIES = listOf(
        "AFGANISTAN", "ALBANIA", "ALEMANIA", "ANDORRA", "ANGOLA", "ANTIGUA Y BARBUDA",
        "ARABIA SAUDITA", "ARGELIA", "ARGENTINA", "ARMENIA", "AUSTRALIA", "AUSTRIA",
        "AZERBAIYAN", "BAHAMAS", "BANGLADES", "BARBADOS", "BAHREIN", "BELGICA",
        "BELICE", "BENIN", "BIELORRUSIA", "BIRMANIA", "BOLIVIA", "BOSNIA-HERZEGOVINA",
        "BOTSUANA", "BRASIL", "BRUNEI", "BULGARIA", "BURKINA FASO", "BURUNDI",
        "BUTAN", "CABO VERDE", "CAMBOYA", "CAMERUN", "CANADA", "CATAR", "CHAD",
        "CHILE", "CHINA", "CHIPRE", "COLOMBIA", "COMORAS", "CONGO", "COREA DEL NORTE",
        "COREA DEL SUR", "COSTA DE MARFIL", "COSTA RICA", "CROACIA", "CUBA", "DINAMARCA",
        "DJIBOUTI", "DOMINICA", "ECUADOR", "EGIPTO", "EL SALVADOR",
        "EMIRATOS ARABES UNIDOS", "ERITREA", "ESLOVAQUIA", "ESLOVENIA", "ESPAÑA",
        "ESTADOS UNIDOS", "ESTONIA", "ETIOPIA", "FILIPINAS", "FINLANDIA", "FIJI",
        "FRANCIA", "GABON", "GAMBIA", "GEORGIA", "GHANA", "GRANADA", "GRECIA",
        "GUATEMALA", "GUINEA", "GUINEA ECUATORIAL", "GUINEA-BISAU", "GUYANA", "HAITI",
        "HONDURAS", "HUNGRIA", "INDIA", "INDONESIA", "IRAK", "IRAN", "IRLANDA",
        "ISLANDIA", "ISLAS MARSHALL", "ISLAS SALOMON", "ISRAEL", "ITALIA", "JAMAICA",
        "JAPON", "JORDANIA", "KAZAJISTAN", "KENIA", "KIRGUISTAN", "KIRIBATI",
        "KOSOVO", "KUWAIT", "LAOS", "LESOTO", "LETONIA", "LIBANO", "LIBERIA",
        "LIBIA", "LIECHTENSTEIN", "LITUANIA", "LUXEMBURGO", "MADAGASCAR", "MALASIA",
        "MALAUI", "MALDIVAS", "MALI", "MALTA", "MARRUECOS", "MAURICIO", "MAURITANIA",
        "MEXICO", "MICRONESIA", "MOLDAVIA", "MONACO", "MONGOLIA", "MONTENEGRO",
        "MOZAMBIQUE", "NAMIBIA", "NAURU", "NEPAL", "NICARAGUA", "NIGER", "NIGERIA",
        "NORUEGA", "NUEVA ZELANDA", "OMAN", "PAKISTAN", "PALAOS", "PALESTINA",
        "PANAMA", "PAPUA NUEVA GUINEA", "PARAGUAY", "PERU", "POLONIA", "PORTUGAL",
        "REINO UNIDO", "REPUBLICA CENTROAFRICANA", "REPUBLICA CHECA",
        "REPUBLICA DEMOCRATICA DEL CONGO", "REPUBLICA DOMINICANA", "RUANDA",
        "RUMANIA", "RUSIA", "SAMOA", "SAN CRISTOBAL Y NIEVES", "SAN MARINO",
        "SAN VICENTE Y LAS GRANADINAS", "SANTA LUCIA", "SANTO TOME Y PRINCIPE",
        "SENEGAL", "SERBIA", "SEYCHELLES", "SIERRA LEONA", "SINGAPUR", "SIRIA",
        "SOMALIA", "SRI LANKA", "SUAZILANDIA", "SUDAN", "SUDAN DEL SUR", "SUECIA",
        "SUIZA", "SURINAM", "TAILANDIA", "TANZANIA", "TAYIKISTAN", "TIMOR ORIENTAL",
        "TOGO", "TONGA", "TRINIDAD Y TOBAGO", "TUNEZ", "TURKMENISTAN", "TURQUIA",
        "TUVALU", "UCRANIA", "UGANDA", "URUGUAY", "UZBEKISTAN", "VANUATU",
        "VATICANO", "VENEZUELA", "VIETNAM", "YEMEN", "YIBUTI", "ZAMBIA", "ZIMBABUE"
    )
}
