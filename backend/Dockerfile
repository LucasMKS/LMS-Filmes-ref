FROM eclipse-temurin:21-jre-alpine AS runtime
WORKDIR /app
RUN addgroup -S spring && adduser -S spring -G spring
USER spring:spring
EXPOSE 8080
ENTRYPOINT ["java", "-jar", "app.jar"]

# O GitHub Actions já compilou e testou este JAR antes de publicar a imagem.
FROM runtime AS ci
COPY target/*.jar app.jar

# O Docker Compose local continua compilando a partir dos fontes.
FROM maven:3.9-eclipse-temurin-21-alpine AS builder
WORKDIR /build
COPY pom.xml .
COPY src ./src
RUN --mount=type=cache,target=/root/.m2 mvn -B -ntp package -DskipTests

FROM runtime AS app
COPY --from=builder /build/target/*.jar app.jar
