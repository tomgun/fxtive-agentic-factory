"""Generate a known-good response, without involving any model."""
import json
import sys
from test_pilot import solution

prefix = 'engineering-pilot/' if '--adopt' in sys.argv else ''
print(json.dumps({'files':{prefix+k:v for k,v in solution().items()}},indent=2))
