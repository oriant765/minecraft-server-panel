FROM mcr.microsoft.com/playwright:v1.65.2-noble
WORKDIR /app
COPY automation/package.json ./package.json
RUN npm install --omit=dev
COPY automation/src ./src
ENV NODE_ENV=production
EXPOSE 8080
CMD ["npm","start"]
