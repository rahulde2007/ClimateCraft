import os

ROOT_DIR = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
files = [
    os.path.join(ROOT_DIR, 'frontend', 'style.css'),
    os.path.join(ROOT_DIR, 'frontend', 'analysis.css'),
]
for f in files:
    with open(f, 'r', encoding='utf-8') as file:
        content = file.read()
    
    # Replace the incorrectly formatted CSS selector
    content = content.replace('[data-theme=" light\\]', '[data-theme="light"]')
    
    with open(f, 'w', encoding='utf-8') as file:
        file.write(content)
