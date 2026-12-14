def test_health(client) -> None:
    response = client.get("/api/health")

    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


def test_root_serves_static_html(client) -> None:
    response = client.get("/")

    assert response.status_code == 200
    assert "Hello world" in response.text
