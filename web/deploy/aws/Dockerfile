# The AWS layer on the DreamSuite Admin image: adds the Amazon RDS certificate bundle for the Region, so the server
# checks the database's certificate (DATABASE_CA=/app/rds-ca.pem). Built by .github/workflows/deploy-aws.yml after it
# builds web/Dockerfile; rds-ca.pem is downloaded over HTTPS from Amazon's trust store in that run.
ARG BASE
FROM ${BASE}
COPY --chown=root:root --chmod=0444 rds-ca.pem /app/rds-ca.pem
