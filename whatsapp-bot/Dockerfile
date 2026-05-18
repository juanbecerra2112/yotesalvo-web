# Usar la imagen completa de Node 18
FROM node:20

# Directorio de trabajo
WORKDIR /app

# ¡LA TRAMPA! Copiamos SOLO package.json (dejamos fuera el lock corrupto)
COPY package.json ./

# Forzamos limpieza de caché y una instalación 100% limpia en la nube
RUN npm cache clean --force && npm install

# Copiar el resto del código
COPY . .

# Exponer el puerto
EXPOSE 8080

# Comando de inicio
CMD ["node", "index.js"]