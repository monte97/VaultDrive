.PHONY: up down seed logs clean openfga-test restart-api

up:
	docker compose up -d --build

down:
	docker compose down

seed:
	bash openfga/seed.sh

logs:
	docker compose logs -f

clean:
	docker compose down -v --remove-orphans

openfga-test:
	@echo "Running OpenFGA model tests..."
	@command -v fga >/dev/null 2>&1 || { echo "Install the OpenFGA CLI: https://openfga.dev/docs/getting-started/install-sdk"; exit 1; }
	fga model test --tests openfga/store.fga.yaml

restart-api:
	docker compose restart vaultdrive-api
