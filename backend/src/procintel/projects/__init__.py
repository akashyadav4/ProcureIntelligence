"""The project catalogue: every project in the data (not only the ones with procurement packages), with its facts,
its country, how many packages it has by status, and its reports.

    schemas   the response shapes (they are also the API's documentation, at /docs)
    catalog   reading the list and one project from the data

The Monitoring screens (procintel.monitoring) answer a different question: how the packages of the projects with
active procurement are doing. This module reuses its package classification, so the two agree on what a package's
status is, and adds the projects that have no packages.
"""
