# syntax=docker/dockerfile:1
FROM maven:3.9-eclipse-temurin-17 AS build
WORKDIR /src
COPY pom.xml .
COPY src/main/ src/main/
RUN --mount=type=cache,target=/root/.m2 mvn -B -DskipTests package

FROM eclipse-temurin:17-jre-alpine
RUN apk add --no-cache curl && addgroup -S -g 10001 coldguard \
    && adduser -S -D -H -u 10001 -G coldguard coldguard
WORKDIR /app
COPY --from=build /src/target/hospital-fridge-backend-*.jar /app/backend.jar
USER 10001:10001
EXPOSE 8080
HEALTHCHECK --interval=5s --timeout=4s --start-period=60s --retries=12 \
  CMD curl -fsS "http://127.0.0.1:${MANAGEMENT_PORT:-9090}/actuator/health" || exit 1
ENTRYPOINT ["java", "-jar", "/app/backend.jar"]
