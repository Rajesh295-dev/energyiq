# Multi-stage slim non-root build for EnergyIQ Core API (Java 21 LTS)
FROM eclipse-temurin:21-jdk-alpine AS build
WORKDIR /workspace

COPY .mvn .mvn
COPY mvnw pom.xml ./
RUN chmod +x mvnw && ./mvnw -B -q dependency:go-offline

COPY src src
RUN ./mvnw -B -q -DskipTests package

FROM eclipse-temurin:21-jre-alpine AS runtime
RUN addgroup -S energyiq && adduser -S energyiq -G energyiq
WORKDIR /app
COPY --from=build --chown=energyiq:energyiq /workspace/target/core-api-*.jar /app/app.jar

USER energyiq
EXPOSE 8081
HEALTHCHECK --interval=15s --timeout=3s --start-period=25s --retries=3 \
  CMD wget -qO- http://127.0.0.1:8081/actuator/health/liveness >/dev/null 2>&1 || exit 1
ENTRYPOINT ["java", "-XX:MaxRAMPercentage=75.0", "-jar", "/app/app.jar"]
