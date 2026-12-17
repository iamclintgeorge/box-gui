"""gunicorn entry point: `gunicorn box_gui.wsgi:app`."""

from box_gui.app import create_app

app = create_app()
