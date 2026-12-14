# What an agent writes outside its home, such as in /tmp, stays its own. The
# shared folder has its own rule, which wins over this one.
umask 077
