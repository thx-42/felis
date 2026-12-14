# What an agent writes outside its home, such as in /tmp, stays its own. The
# home and the shared folder have rules of their own (default ACLs, set by
# felis-seat and felis-computer), which win over this one.
umask 077
