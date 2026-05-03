# Usamos la imagen ligera de Node.js 18 como base
FROM node:18-slim

# Instalamos las dependencias del sistema necesarias para Puppeteer/Chromium
# Estas librerías permiten que el navegador se ejecute en un entorno Linux sin servidor X
RUN apt-get update && apt-get install -y \
    wget \
    gnupg \
    ca-certificates \
    procps \
    libnss3 \
    libatk1.0-0 \
    libatk-bridge2.0-0 \
    libcups2 \
    libdrm2 \
    libxkbcommon0 \
    libxcomposite1 \
    libxdamage1 \
    libxext6 \
    libxfixes3 \
    libxrandr2 \
    libgbm1 \
    libpango-1.0-0 \
    libcairo2 \
    libasound2 \
    && rm -rf /var/lib/apt/lists/*

# Establecemos el directorio de trabajo dentro del contenedor
WORKDIR /app

# Copiamos primero los archivos de dependencias para aprovechar la cache de Docker
COPY package*.json ./

# Instalamos solo las dependencias de producción
RUN npm install --omit=dev

# Copiamos el resto del código fuente (index.js, etc.)
COPY . .

# Creamos el directorio para la sesión de WhatsApp y damos permisos al usuario node
# Esto es crítico para que LocalAuth pueda guardar los datos de conexión
RUN mkdir -p .wwebjs_auth && chown -R node:node /app

# Cambiamos al usuario no-root por razones de seguridad
USER node

# Exponemos el puerto 8080 (puerto por defecto en Google Cloud Run)
EXPOSE 8080

# Comando para iniciar el microservicio
CMD [ "npm", "start" ]
