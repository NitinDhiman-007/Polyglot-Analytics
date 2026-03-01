# Polyglot Analytics - Makefile for easy management

.PHONY: help build up down restart logs clean install

help:
	@echo "Polyglot Analytics - Available Commands"
	@echo "========================================"
	@echo "make install     - Install all dependencies"
	@echo "make build      - Build all Docker images"
	@echo "make up         - Start all services"
	@echo "make down       - Stop all services"
	@echo "make restart    - Restart all services"
	@echo "make logs       - View logs"
	@echo "make clean      - Clean up containers and volumes"

install:
	cd frontend && npm install
	cd ingestion-service && cargo build --release
	cd ai-service && pip install -r requirements.txt

build:
	docker-compose build

up:
	docker-compose up -d

down:
	docker-compose down

restart:
	docker-compose restart

logs:
	docker-compose logs -f

clean:
	docker-compose down -v
	rm -rf frontend/.next
	rm -rf ingestion-service/target

# Development commands
dev-frontend:
	cd frontend && npm run dev

dev-ingestion:
	cd ingestion-service && cargo run --release

dev-ai:
	cd ai-service && python main.py

# Generate test events
generate-events:
	@echo "Generating test events..."
	@for i in $$(seq 1 100); do \
		echo "{\"eventId\": \"evt_$$i\", \"userId\": \"user_$$(($i % 10))\", \"sessionId\": \"sess_$$(($i % 5))\", \"eventType\": \"click\", \"pageUrl\": \"/page_$$(($i % 3))\", \"timestamp\": $(shell date +%s)}"; \
	done
